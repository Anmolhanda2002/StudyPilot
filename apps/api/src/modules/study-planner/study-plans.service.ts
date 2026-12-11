import { Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { paginationQuerySchema, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { toObjectId } from '../../core/tenancy.js';
import { objectIdSchema } from '../../core/validators.js';
import { generateText } from '../ai-providers/ai.service.js';
import { languageName } from '../ai-providers/prompts.js';
import { ChapterModel, SubjectModel } from '../courses/course.models.js';
import { courseReadScope } from '../../core/catalog-scope.js';
import { CourseModel } from '../courses/course.models.js';
import { resolveVisibleExaminations } from '../examinations/examinations.service.js';
import { recordStudyActivity } from '../performance/learning-stats.service.js';
import { TopicStatModel } from '../performance/scoring.js';
import { consumeAiRequest } from '../subscriptions/usage.service.js';
import { UserModel } from '../users/user.model.js';
import { MAX_PLAN_DAYS, buildPlan, studyDays, toDateOnly, type PlannerSubject } from './planner.js';
import { StudyPlanModel, StudySessionModel } from './study-plan.models.js';

// ===================================================================== validators
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');

export const generatePlanSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    examination: objectIdSchema.optional(),
    examDate: z.coerce.date(),
    startDate: z.coerce.date().optional(),
    dailyHours: z.number().min(0.5).max(16),
    preferredDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    preparationLevel: z.enum(['beginner', 'intermediate', 'advanced']),
    subjects: z
      .array(z.object({ name: z.string().trim().min(1).max(150), subject: objectIdSchema.optional(), priority: z.enum(['low', 'medium', 'high']).default('medium') }))
      .min(1)
      .max(20),
    weakTopics: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
    useWeakTopicsFromPerformance: z.boolean().default(true),
    preferredStartTime: timeSchema.optional(),
    useAi: z.boolean().default(true),
    language: z.enum(['en', 'hi', 'pa']).default('en'),
  })
  .superRefine((v, ctx) => {
    const start = toDateOnly(v.startDate ?? new Date());
    if (toDateOnly(v.examDate) <= start) ctx.addIssue({ code: 'custom', path: ['examDate'], message: 'Exam date must be after the start date' });
    if ((toDateOnly(v.examDate).getTime() - start.getTime()) / 86_400_000 > MAX_PLAN_DAYS) {
      ctx.addIssue({ code: 'custom', path: ['examDate'], message: `Plans can cover at most ${MAX_PLAN_DAYS} days` });
    }
  });

export const updatePlanSchema = z
  .object({ title: z.string().trim().min(2).max(200).optional(), status: z.enum(['active', 'completed', 'archived']).optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const sessionsQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  plan: objectIdSchema.optional(),
  status: z.enum(['planned', 'completed', 'skipped', 'rescheduled']).optional(),
});

export const createSessionSchema = z.object({
  date: z.coerce.date(),
  startTime: timeSchema.optional(),
  durationMinutes: z.number().int().min(5).max(600),
  type: z.enum(['study', 'revision', 'practice_test', 'break']),
  title: z.string().trim().min(1).max(200),
  topic: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const updateSessionSchema = z
  .object({
    status: z.enum(['planned', 'completed', 'skipped']).optional(),
    actualMinutes: z.number().int().min(0).max(600).optional(),
    notes: z.string().trim().max(2000).optional(),
    startTime: timeSchema.nullable().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    durationMinutes: z.number().int().min(5).max(600).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const rescheduleSchema = z.object({ date: z.coerce.date(), startTime: timeSchema.optional() });
export const listPlansQuerySchema = paginationQuerySchema.extend({ status: z.enum(['draft', 'active', 'completed', 'archived']).optional() });

type GenerateInput = z.infer<typeof generatePlanSchema>;

// ===================================================================== plans
async function resolveSubjects(auth: AuthContext, subjects: GenerateInput['subjects']): Promise<PlannerSubject[]> {
  const out: PlannerSubject[] = [];
  for (const s of subjects) {
    if (!s.subject) {
      out.push({ name: s.name, subject: null, priority: s.priority, items: [] });
      continue;
    }
    const subject = await SubjectModel.findById(toObjectId(s.subject, 'Subject')).lean();
    const visible = subject && (await CourseModel.exists({ $and: [{ _id: subject.course }, courseReadScope(auth)] }));
    if (!subject || !visible) throw AppError.validation([{ path: 'subjects', message: `Subject ${s.subject} does not exist` }]);
    const chapters = await ChapterModel.find({ subject: subject._id, status: 'published' }, { title: 1 }).sort({ order: 1 }).lean();
    out.push({
      name: s.name || subject.name,
      subject: String(subject._id),
      priority: s.priority,
      items: chapters.map((c) => ({ title: c.title, chapter: String(c._id) })),
    });
  }
  return out;
}

export async function generatePlan(auth: AuthContext, input: GenerateInput, requestId?: string) {
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  const startDate = toDateOnly(input.startDate ?? new Date());
  const examDate = toDateOnly(input.examDate);
  const preferredDays = input.preferredDays?.length ? input.preferredDays : [0, 1, 2, 3, 4, 5, 6];
  if (studyDays(startDate, examDate, preferredDays).length === 0) {
    throw AppError.validation([{ path: 'preferredDays', message: 'No study days fall between the start and exam dates' }]);
  }
  const [examination] = await resolveVisibleExaminations(auth, input.examination ? [input.examination] : [], 'examination');
  const subjects = await resolveSubjects(auth, input.subjects);

  let weakTopics = input.weakTopics ?? [];
  if (input.useWeakTopicsFromPerformance) {
    const weak = await TopicStatModel.find({ user: auth.userId, attempted: { $gte: 3 }, mastery: { $lt: 0.6 } })
      .sort({ mastery: 1 })
      .limit(5)
      .lean();
    weakTopics = [...new Set([...weakTopics, ...weak.map((w) => w.topic)])];
  }

  const sessions = buildPlan({
    startDate,
    examDate,
    dailyMinutes: Math.round(input.dailyHours * 60),
    preferredDays,
    level: input.preparationLevel,
    subjects,
    weakTopics,
  });

  const counts = sessions.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s.type]: (acc[s.type] ?? 0) + 1 }), {});
  const offlineRationale = () =>
    [
      `This plan spreads ${sessions.length} sessions over ${new Set(sessions.map((s) => s.date.getTime())).size} study days before your exam.`,
      `High-priority subjects (${subjects.filter((s) => s.priority === 'high').map((s) => s.name).join(', ') || 'none'}) get the most time.`,
      `It includes ${counts.revision ?? 0} revision blocks (spaced every few days), ${counts.practice_test ?? 0} practice tests, and a final revision phase before the exam.`,
      weakTopics.length ? `Extra practice is scheduled for your weak topics: ${weakTopics.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

  let rationale = offlineRationale();
  let ai: { provider: string | null; model: string | null } = { provider: null, model: null };
  if (input.useAi) {
    await consumeAiRequest(auth);
    const res = await generateText(
      { feature: 'planner', userId: auth.userId, organizationId: auth.organizationId, ...(requestId ? { requestId } : {}) },
      [
        {
          role: 'system',
          content: `You are a study coach. In ${languageName(input.language)}, explain this study plan to the student in under 180 words: why time is split this way, how revision and practice tests are used, and 3 practical tips for a ${input.preparationLevel} learner. Plain text, no headings.`,
        },
        {
          role: 'user',
          content: JSON.stringify({
            examDate: examDate.toISOString().slice(0, 10),
            dailyHours: input.dailyHours,
            subjects: subjects.map((s) => ({ name: s.name, priority: s.priority, chapters: s.items.length })),
            weakTopics,
            sessionCounts: counts,
          }),
        },
      ],
      { maxTokens: 500, devFallback: offlineRationale },
    );
    rationale = res.data;
    ai = { provider: res.provider, model: res.model };
  }

  const plan = await StudyPlanModel.create({
    user: auth.userId,
    organization: auth.organizationId,
    title: input.title ?? `Plan for ${examDate.toISOString().slice(0, 10)}`,
    examination: examination ?? null,
    examDate,
    startDate,
    dailyHours: input.dailyHours,
    preferredDays,
    preparationLevel: input.preparationLevel,
    subjects: subjects.map((s) => ({ subject: s.subject, name: s.name, priority: s.priority })),
    weakTopics,
    status: 'active',
    generatedBy: input.useAi ? 'ai' : 'manual',
    ai: { ...ai, rationale: rationale.slice(0, 5000) },
  });
  await StudySessionModel.insertMany(
    sessions.map((s) => ({
      plan: plan._id,
      user: auth.userId,
      date: s.date,
      startTime: input.preferredStartTime ?? null,
      durationMinutes: s.durationMinutes,
      type: s.type,
      title: s.title.slice(0, 200),
      subject: s.subject,
      chapter: s.chapter,
      topic: s.topic?.slice(0, 150) ?? null,
    })),
  );
  return { plan: plan.toObject({ versionKey: false }), sessionCount: sessions.length };
}

export async function listPlans(auth: AuthContext, query: z.infer<typeof listPlansQuerySchema>) {
  const filter: Record<string, unknown> = { user: auth.userId };
  if (query.status) filter.status = query.status;
  const [items, total] = await Promise.all([
    StudyPlanModel.find(filter, { __v: 0 }).sort({ createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    StudyPlanModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

async function loadPlan(auth: AuthContext, id: string) {
  const plan = await StudyPlanModel.findOne({ _id: toObjectId(id, 'Study plan'), user: auth.userId });
  if (!plan) throw AppError.notFound('Study plan');
  return plan;
}

export async function getPlan(auth: AuthContext, id: string) {
  const plan = await loadPlan(auth, id);
  const stats = await StudySessionModel.aggregate<{ _id: string; count: number; minutes: number }>([
    { $match: { plan: plan._id } },
    { $group: { _id: '$status', count: { $sum: 1 }, minutes: { $sum: '$durationMinutes' } } },
  ]);
  const by = Object.fromEntries(stats.map((s) => [s._id, s]));
  const total = stats.reduce((s, x) => s + x.count, 0);
  return {
    ...plan.toObject({ versionKey: false }),
    progress: {
      totalSessions: total,
      completed: by.completed?.count ?? 0,
      skipped: by.skipped?.count ?? 0,
      planned: by.planned?.count ?? 0,
      completionPercent: total ? Math.round(((by.completed?.count ?? 0) / total) * 100) : 0,
      daysLeft: Math.max(0, Math.ceil((plan.examDate.getTime() - Date.now()) / 86_400_000)),
    },
  };
}

export async function updatePlan(auth: AuthContext, id: string, input: z.infer<typeof updatePlanSchema>) {
  const plan = await loadPlan(auth, id);
  plan.set(input);
  await plan.save();
  return plan.toObject({ versionKey: false });
}

export async function deletePlan(auth: AuthContext, id: string) {
  const plan = await loadPlan(auth, id);
  plan.set({ deletedAt: new Date() });
  await plan.save();
  await StudySessionModel.deleteMany({ plan: plan._id, status: 'planned' });
}

/**
 * Moves missed sessions (planned, in the past) onto upcoming study days, spreading them so no
 * day exceeds the plan's daily hours by more than one extra block.
 */
export async function rebalancePlan(auth: AuthContext, id: string) {
  const plan = await loadPlan(auth, id);
  const today = toDateOnly(new Date());
  const missed = await StudySessionModel.find({ plan: plan._id, status: 'planned', date: { $lt: today } }).sort({ date: 1 });
  if (missed.length === 0) return { moved: 0 };
  const upcoming = studyDays(today, plan.examDate, plan.preferredDays ?? []);
  if (upcoming.length === 0) throw AppError.conflict('There are no study days left before the exam');

  const load = new Map<number, number>();
  const existing = await StudySessionModel.aggregate<{ _id: Date; minutes: number }>([
    { $match: { plan: plan._id, date: { $gte: today }, status: 'planned' } },
    { $group: { _id: '$date', minutes: { $sum: '$durationMinutes' } } },
  ]);
  for (const e of existing) load.set(e._id.getTime(), e.minutes);
  const cap = plan.dailyHours * 60 + 60;
  let cursor = 0;
  for (const s of missed) {
    let tries = 0;
    while (tries < upcoming.length && (load.get(upcoming[cursor]!.getTime()) ?? 0) + s.durationMinutes > cap) {
      cursor = (cursor + 1) % upcoming.length;
      tries += 1;
    }
    const day = upcoming[cursor]!;
    await StudySessionModel.create({
      plan: s.plan,
      user: s.user,
      date: day,
      startTime: s.startTime,
      durationMinutes: s.durationMinutes,
      type: s.type,
      title: s.title,
      subject: s.subject,
      chapter: s.chapter,
      topic: s.topic,
      rescheduledFrom: s._id,
    });
    s.status = 'rescheduled';
    await s.save();
    load.set(day.getTime(), (load.get(day.getTime()) ?? 0) + s.durationMinutes);
    cursor = (cursor + 1) % upcoming.length;
  }
  return { moved: missed.length };
}

// ===================================================================== sessions
export async function listSessions(auth: AuthContext, query: z.infer<typeof sessionsQuerySchema>) {
  const from = toDateOnly(query.from ?? new Date(Date.now() - 7 * 86_400_000));
  const to = toDateOnly(query.to ?? new Date(from.getTime() + 37 * 86_400_000));
  if (to.getTime() - from.getTime() > 120 * 86_400_000) throw AppError.validation([{ path: 'to', message: 'Range can be at most 120 days' }]);
  const filter: Record<string, unknown> = { user: auth.userId, date: { $gte: from, $lte: to } };
  if (query.plan) filter.plan = new Types.ObjectId(query.plan);
  if (query.status) filter.status = query.status;
  return StudySessionModel.find(filter, { __v: 0 }).sort({ date: 1, startTime: 1, createdAt: 1 }).lean();
}

export async function addSession(auth: AuthContext, planId: string, input: z.infer<typeof createSessionSchema>) {
  const plan = await loadPlan(auth, planId);
  const s = await StudySessionModel.create({ ...input, date: toDateOnly(input.date), plan: plan._id, user: auth.userId });
  return s.toObject({ versionKey: false });
}

async function loadSession(auth: AuthContext, id: string) {
  const s = await StudySessionModel.findOne({ _id: toObjectId(id, 'Session'), user: auth.userId });
  if (!s) throw AppError.notFound('Session');
  return s;
}

export async function updateSession(auth: AuthContext, id: string, input: z.infer<typeof updateSessionSchema>) {
  const s = await loadSession(auth, id);
  if (s.status === 'rescheduled') throw AppError.conflict('This session was rescheduled; update the new one instead');
  const wasCompleted = s.status === 'completed';
  s.set(input);
  if (input.status === 'completed' && !wasCompleted) {
    s.completedAt = new Date();
    s.actualMinutes ??= s.durationMinutes;
    await recordStudyActivity(auth.userId, s.actualMinutes ?? s.durationMinutes);
  }
  if (input.status && input.status !== 'completed') s.completedAt = null;
  await s.save();
  return s.toObject({ versionKey: false });
}

export async function rescheduleSession(auth: AuthContext, id: string, input: z.infer<typeof rescheduleSchema>) {
  const s = await loadSession(auth, id);
  if (s.status !== 'planned' && s.status !== 'skipped') throw AppError.conflict('Only planned or skipped sessions can be rescheduled');
  const moved = await StudySessionModel.create({
    plan: s.plan,
    user: s.user,
    date: toDateOnly(input.date),
    startTime: input.startTime ?? s.startTime,
    durationMinutes: s.durationMinutes,
    type: s.type,
    title: s.title,
    subject: s.subject,
    chapter: s.chapter,
    topic: s.topic,
    notes: s.notes,
    rescheduledFrom: s._id,
  });
  s.status = 'rescheduled';
  await s.save();
  return moved.toObject({ versionKey: false });
}

export async function deleteSession(auth: AuthContext, id: string) {
  const s = await loadSession(auth, id);
  await s.deleteOne();
}

/** Used by the reminder scheduler. */
export async function usersWithSessionsOn(day: Date) {
  const rows = await StudySessionModel.aggregate<{ _id: Types.ObjectId; count: number; minutes: number }>([
    { $match: { date: toDateOnly(day), status: 'planned' } },
    { $group: { _id: '$user', count: { $sum: 1 }, minutes: { $sum: '$durationMinutes' } } },
  ]);
  const users = await UserModel.find({ _id: { $in: rows.map((r) => r._id) }, status: 'active' }, { organization: 1 }).lean();
  const org = new Map(users.map((u) => [String(u._id), u.organization]));
  return rows.filter((r) => org.has(String(r._id))).map((r) => ({ ...r, organization: org.get(String(r._id))! }));
}
