import { Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { escapeRegex, paginationQuerySchema, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, orgScope, toObjectId } from '../../core/tenancy.js';
import { objectIdSchema } from '../../core/validators.js';
import { AIUsageLogModel } from '../ai-providers/ai-usage-log.model.js';
import { MessageModel } from '../ai-tutor/conversation.models.js';
import { QuizAttemptModel } from '../ai-quizzes/quiz.models.js';
import { DocumentModel } from '../documents/document.models.js';
import { FlashcardReviewModel } from '../flashcards/flashcard.models.js';
import { ExamAttemptModel } from '../mock-exams/mock-exam.models.js';
import { OrganizationModel } from '../organizations/organization.model.js';
import { TopicStatModel } from '../performance/scoring.js';
import { UserProgressModel } from '../performance/user-progress.model.js';
import { StudySessionModel } from '../study-planner/study-plan.models.js';
import { SubscriptionModel } from '../subscriptions/subscription.models.js';
import { UserModel } from '../users/user.model.js';

const DAY = 86_400_000;

export const rangeQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  organization: objectIdSchema.optional(),
});
export const studentsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['name', 'accuracy', 'streak', 'lastActive']).default('lastActive'),
  organization: objectIdSchema.optional(),
});
type Range = z.infer<typeof rangeQuerySchema>;

function range(q: Range, defaultDays = 30) {
  const to = q.to ?? new Date();
  const from = q.from ?? new Date(to.getTime() - defaultDays * DAY);
  if (to.getTime() - from.getTime() > 366 * DAY) throw AppError.validation([{ path: 'from', message: 'Range can be at most one year' }]);
  return { from, to };
}

const dayKey = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };

// ===================================================================== student analytics

/** Full learning analytics for one student (self, or a student a staff member may view). */
export async function studentAnalytics(userId: Types.ObjectId, days = 90) {
  const since = new Date(Date.now() - days * DAY);
  const [user, quizTrend, examTrend, topics, studyByDay, flashcardReviews, exams, tutorQuestions, progress] = await Promise.all([
    UserModel.findById(userId, { name: 1, email: 1, learningStats: 1, examGoals: 1, lastLoginAt: 1, createdAt: 1 }).lean(),
    QuizAttemptModel.aggregate<{ _id: string; attempts: number; accuracy: number }>([
      { $match: { user: userId, status: { $ne: 'in_progress' }, submittedAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%G-W%V', date: '$submittedAt' } }, attempts: { $sum: 1 }, accuracy: { $avg: '$result.accuracy' } } },
      { $sort: { _id: 1 } },
    ]),
    ExamAttemptModel.aggregate<{ _id: string; attempts: number; accuracy: number }>([
      { $match: { user: userId, status: { $ne: 'in_progress' }, submittedAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%G-W%V', date: '$submittedAt' } }, attempts: { $sum: 1 }, accuracy: { $avg: '$result.accuracy' } } },
      { $sort: { _id: 1 } },
    ]),
    TopicStatModel.find({ user: userId }, { topic: 1, attempted: 1, correct: 1, mastery: 1, lastAttemptAt: 1 }).sort({ mastery: 1 }).lean(),
    StudySessionModel.aggregate<{ _id: string; minutes: number; sessions: number }>([
      { $match: { user: userId, status: 'completed', completedAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$completedAt' } },
          minutes: { $sum: { $ifNull: ['$actualMinutes', '$durationMinutes'] } },
          sessions: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    FlashcardReviewModel.countDocuments({ user: userId, reviewedAt: { $gte: since } }),
    ExamAttemptModel.find({ user: userId, status: { $ne: 'in_progress' } }, { mockExam: 1, result: 1, submittedAt: 1, attemptNumber: 1 })
      .populate('mockExam', 'title totalMarks')
      .sort({ submittedAt: -1 })
      .limit(10)
      .lean(),
    MessageModel.countDocuments({ user: userId, role: 'user', createdAt: { $gte: since } }),
    UserProgressModel.find({ user: userId }, { course: 1, progressPercent: 1, studyMinutes: 1, lastAccessedAt: 1 })
      .populate('course', 'title')
      .sort({ lastAccessedAt: -1 })
      .limit(10)
      .lean(),
  ]);
  if (!user) throw AppError.notFound('Student');

  const weeks = new Map<string, { week: string; quizAccuracy: number | null; examAccuracy: number | null; attempts: number }>();
  for (const q of quizTrend) weeks.set(q._id, { week: q._id, quizAccuracy: Math.round(q.accuracy ?? 0), examAccuracy: null, attempts: q.attempts });
  for (const e of examTrend) {
    const w = weeks.get(e._id) ?? { week: e._id, quizAccuracy: null, examAccuracy: null, attempts: 0 };
    w.examAccuracy = Math.round(e.accuracy ?? 0);
    w.attempts += e.attempts;
    weeks.set(e._id, w);
  }
  const practiced = topics.filter((t) => t.attempted >= 3);
  const totalAttempted = topics.reduce((s, t) => s + t.attempted, 0);
  const totalCorrect = topics.reduce((s, t) => s + t.correct, 0);

  return {
    student: { _id: user._id, name: user.name, email: user.email, lastLoginAt: user.lastLoginAt, joinedAt: user.createdAt },
    summary: {
      currentStreak: user.learningStats?.currentStreak ?? 0,
      longestStreak: user.learningStats?.longestStreak ?? 0,
      totalStudyMinutes: user.learningStats?.totalStudyMinutes ?? 0,
      questionsAnswered: totalAttempted,
      overallAccuracy: totalAttempted ? Math.round((totalCorrect / totalAttempted) * 100) : null,
      flashcardReviews,
      tutorQuestions,
      examsTaken: exams.length,
    },
    accuracyTrend: [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)),
    studyTime: studyByDay.map((d) => ({ date: d._id, minutes: d.minutes, sessions: d.sessions })),
    topics: topics.map((t) => ({
      topic: t.topic,
      attempted: t.attempted,
      accuracy: t.attempted ? Math.round((t.correct / t.attempted) * 100) : 0,
      mastery: Math.round(t.mastery * 100),
      lastAttemptAt: t.lastAttemptAt,
    })),
    strengths: [...practiced].sort((a, b) => b.mastery - a.mastery).slice(0, 5).map((t) => t.topic),
    weaknesses: practiced.slice(0, 5).map((t) => t.topic),
    recentExams: exams,
    courses: progress,
    recommendations: buildRecommendations(practiced.slice(0, 3).map((t) => t.topic), user.learningStats?.currentStreak ?? 0, flashcardReviews),
  };
}

function buildRecommendations(weak: string[], streak: number, reviews: number) {
  const recs: { type: string; title: string; detail: string; action?: Record<string, unknown> }[] = [];
  for (const topic of weak) {
    recs.push({
      type: 'practice',
      title: `Practise ${topic}`,
      detail: `Your accuracy on ${topic} is below target. Take a focused 10-question quiz.`,
      action: { route: '/quizzes/new', source: { type: 'topic', topic } },
    });
  }
  if (reviews === 0) recs.push({ type: 'flashcards', title: 'Start spaced repetition', detail: 'Review flashcards for 10 minutes a day to retain what you study.', action: { route: '/flashcards' } });
  if (streak === 0) recs.push({ type: 'habit', title: 'Restart your streak', detail: 'Study for even 15 minutes today to build momentum.', action: { route: '/planner' } });
  return recs;
}

// ===================================================================== staff: students

/** Which students a staff member may view: instructors their assigned students, admins their org. */
function studentFilter(auth: AuthContext, organization?: string): Record<string, unknown> {
  const filter: Record<string, unknown> = { role: 'student', ...orgScope(auth) };
  if (isPlatformScope(auth) && organization) filter.organization = new Types.ObjectId(organization);
  if (auth.role === 'instructor') filter.assignedInstructors = auth.userId;
  return filter;
}

export async function listStudents(auth: AuthContext, query: z.infer<typeof studentsQuerySchema>) {
  const filter = studentFilter(auth, query.organization);
  if (query.search) {
    const rx = { $regex: escapeRegex(query.search), $options: 'i' };
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const sort: Record<string, 1 | -1> =
    query.sort === 'name' ? { name: 1 } : query.sort === 'streak' ? { 'learningStats.currentStreak': -1 } : { 'learningStats.lastStudyDate': -1, lastLoginAt: -1 };
  const [users, total] = await Promise.all([
    UserModel.find(filter, { name: 1, email: 1, learningStats: 1, lastLoginAt: 1, status: 1, createdAt: 1 })
      .sort(sort)
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    UserModel.countDocuments(filter),
  ]);
  const ids = users.map((u) => u._id);
  const acc = await TopicStatModel.aggregate<{ _id: Types.ObjectId; attempted: number; correct: number }>([
    { $match: { user: { $in: ids } } },
    { $group: { _id: '$user', attempted: { $sum: '$attempted' }, correct: { $sum: '$correct' } } },
  ]);
  const byUser = new Map(acc.map((a) => [String(a._id), a]));
  let items = users.map((u) => {
    const a = byUser.get(String(u._id));
    return {
      _id: u._id,
      name: u.name,
      email: u.email,
      status: u.status,
      currentStreak: u.learningStats?.currentStreak ?? 0,
      totalStudyMinutes: u.learningStats?.totalStudyMinutes ?? 0,
      lastStudyDate: u.learningStats?.lastStudyDate ?? null,
      lastLoginAt: u.lastLoginAt,
      questionsAnswered: a?.attempted ?? 0,
      accuracy: a?.attempted ? Math.round((a.correct / a.attempted) * 100) : null,
    };
  });
  if (query.sort === 'accuracy') items = items.sort((x, y) => (y.accuracy ?? -1) - (x.accuracy ?? -1));
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function getStudentForStaff(auth: AuthContext, id: string) {
  const exists = await UserModel.exists({ _id: toObjectId(id, 'Student'), ...studentFilter(auth) });
  if (!exists) throw AppError.notFound('Student');
  return studentAnalytics(new Types.ObjectId(id));
}

// ===================================================================== organization

export async function organizationAnalytics(auth: AuthContext, q: Range) {
  const { from, to } = range(q);
  const scope: Record<string, unknown> = { ...orgScope(auth) };
  if (isPlatformScope(auth) && q.organization) scope.organization = new Types.ObjectId(q.organization);
  const orgMatch = scope.organization ? { organization: scope.organization } : {};
  const period = { $gte: from, $lte: to };
  const weekAgo = new Date(Date.now() - 7 * DAY);

  const [students, activeStudents, newStudents, quizStats, examStats, weakTopics, documents, aiUsage, signups] = await Promise.all([
    UserModel.countDocuments({ ...orgMatch, role: 'student' }),
    UserModel.countDocuments({ ...orgMatch, role: 'student', 'learningStats.lastStudyDate': { $gte: weekAgo } }),
    UserModel.countDocuments({ ...orgMatch, role: 'student', createdAt: period }),
    QuizAttemptModel.aggregate<{ attempts: number; accuracy: number }>([
      { $match: { ...orgMatch, status: { $ne: 'in_progress' }, submittedAt: period } },
      { $group: { _id: null, attempts: { $sum: 1 }, accuracy: { $avg: '$result.accuracy' } } },
    ]),
    ExamAttemptModel.aggregate<{ _id: Types.ObjectId; attempts: number; avgScore: number; accuracy: number }>([
      { $match: { ...orgMatch, status: { $ne: 'in_progress' }, submittedAt: period } },
      { $group: { _id: '$mockExam', attempts: { $sum: 1 }, avgScore: { $avg: '$result.score' }, accuracy: { $avg: '$result.accuracy' } } },
      { $sort: { attempts: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'mockexams', localField: '_id', foreignField: '_id', as: 'exam', pipeline: [{ $project: { title: 1, totalMarks: 1 } }] } },
    ]),
    TopicStatModel.aggregate<{ _id: string; students: number; attempted: number; correct: number }>([
      { $match: { ...orgMatch, attempted: { $gte: 3 } } },
      { $group: { _id: '$topic', students: { $sum: 1 }, attempted: { $sum: '$attempted' }, correct: { $sum: '$correct' } } },
      { $match: { students: { $gte: 1 } } },
      { $addFields: { accuracy: { $divide: ['$correct', '$attempted'] } } },
      { $sort: { accuracy: 1 } },
      { $limit: 10 },
    ]),
    DocumentModel.countDocuments({ ...orgMatch, createdAt: period }),
    AIUsageLogModel.aggregate<{ requests: number; tokens: number; cost: number }>([
      { $match: { ...orgMatch, createdAt: period, status: 'success' } },
      { $group: { _id: null, requests: { $sum: 1 }, tokens: { $sum: '$totalTokens' }, cost: { $sum: '$estimatedCostUsd' } } },
    ]),
    UserModel.aggregate<{ _id: string; count: number }>([
      { $match: { ...orgMatch, role: 'student', createdAt: period } },
      { $group: { _id: dayKey, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  return {
    range: { from, to },
    students: { total: students, activeLast7Days: activeStudents, newInRange: newStudents },
    quizzes: { attempts: quizStats[0]?.attempts ?? 0, averageAccuracy: quizStats[0] ? Math.round(quizStats[0].accuracy ?? 0) : null },
    mockExams: examStats.map((e) => ({
      mockExam: e._id,
      title: (e as unknown as { exam: { title: string }[] }).exam[0]?.title ?? 'Deleted exam',
      attempts: e.attempts,
      averageScore: Math.round((e.avgScore ?? 0) * 100) / 100,
      averageAccuracy: Math.round(e.accuracy ?? 0),
    })),
    weakTopics: weakTopics.map((t) => ({ topic: t._id, students: t.students, accuracy: Math.round((t.correct / t.attempted) * 100) })),
    documentsUploaded: documents,
    ai: {
      requests: aiUsage[0]?.requests ?? 0,
      tokens: aiUsage[0]?.tokens ?? 0,
      estimatedCostUsd: Math.round((aiUsage[0]?.cost ?? 0) * 100) / 100,
    },
    signups: signups.map((s) => ({ date: s._id, count: s.count })),
  };
}

// ===================================================================== platform

export async function platformAnalytics(q: Range) {
  const { from, to } = range(q);
  const period = { $gte: from, $lte: to };
  const [orgs, usersByRole, signups, plans, documentsByStatus, ai] = await Promise.all([
    OrganizationModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    UserModel.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
    UserModel.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: period } },
      { $group: { _id: dayKey, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    SubscriptionModel.aggregate<{ _id: string; count: number }>([
      { $match: { status: { $in: ['active', 'trialing'] } } },
      { $group: { _id: '$plan', count: { $sum: 1 } } },
    ]),
    DocumentModel.aggregate<{ _id: string; count: number; bytes: number }>([
      { $group: { _id: '$status', count: { $sum: 1 }, bytes: { $sum: '$sizeBytes' } } },
    ]),
    AIUsageLogModel.aggregate<{ _id: { provider: string; status: string }; requests: number; tokens: number; cost: number; latency: number }>([
      { $match: { createdAt: period } },
      {
        $group: {
          _id: { provider: '$provider', status: '$status' },
          requests: { $sum: 1 },
          tokens: { $sum: '$totalTokens' },
          cost: { $sum: '$estimatedCostUsd' },
          latency: { $avg: '$latencyMs' },
        },
      },
    ]),
  ]);
  const toMap = (rows: { _id: string; count: number }[]) => Object.fromEntries(rows.map((r) => [r._id, r.count]));
  return {
    range: { from, to },
    organizations: toMap(orgs),
    usersByRole: toMap(usersByRole),
    signups: signups.map((s) => ({ date: s._id, count: s.count })),
    activeSubscriptions: toMap(plans),
    documents: documentsByStatus.map((d) => ({ status: d._id, count: d.count, storageMb: Math.round(d.bytes / 1024 / 1024) })),
    aiProviders: ai.map((a) => ({
      provider: a._id.provider,
      status: a._id.status,
      requests: a.requests,
      tokens: a.tokens,
      estimatedCostUsd: Math.round(a.cost * 100) / 100,
      avgLatencyMs: Math.round(a.latency),
    })),
  };
}

// ===================================================================== AI usage report

export async function aiUsageReport(auth: AuthContext, q: Range) {
  const { from, to } = range(q);
  const match: Record<string, unknown> = { createdAt: { $gte: from, $lte: to }, ...orgScope(auth) };
  if (isPlatformScope(auth) && q.organization) match.organization = new Types.ObjectId(q.organization);
  const [byDay, byFeature, byProvider, topUsers] = await Promise.all([
    AIUsageLogModel.aggregate<{ _id: string; requests: number; tokens: number; cost: number; errors: number }>([
      { $match: match },
      {
        $group: {
          _id: dayKey,
          requests: { $sum: 1 },
          tokens: { $sum: '$totalTokens' },
          cost: { $sum: '$estimatedCostUsd' },
          errors: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    AIUsageLogModel.aggregate<{ _id: string; requests: number; tokens: number; cost: number }>([
      { $match: match },
      { $group: { _id: '$feature', requests: { $sum: 1 }, tokens: { $sum: '$totalTokens' }, cost: { $sum: '$estimatedCostUsd' } } },
      { $sort: { requests: -1 } },
    ]),
    AIUsageLogModel.aggregate<{ _id: { provider: string; model: string }; requests: number; errors: number; fallbacks: number; latency: number; cost: number }>([
      { $match: match },
      {
        $group: {
          _id: { provider: '$provider', model: '$model' },
          requests: { $sum: 1 },
          errors: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } },
          fallbacks: { $sum: { $cond: ['$isFallback', 1, 0] } },
          latency: { $avg: '$latencyMs' },
          cost: { $sum: '$estimatedCostUsd' },
        },
      },
    ]),
    AIUsageLogModel.aggregate<{ _id: Types.ObjectId; requests: number; tokens: number }>([
      { $match: { ...match, user: { $ne: null } } },
      { $group: { _id: '$user', requests: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } },
      { $sort: { requests: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1, email: 1 } }] } },
    ]),
  ]);
  const money = (n: number) => Math.round(n * 10_000) / 10_000;
  return {
    range: { from, to },
    daily: byDay.map((d) => ({ date: d._id, requests: d.requests, tokens: d.tokens, estimatedCostUsd: money(d.cost), errors: d.errors })),
    byFeature: byFeature.map((f) => ({ feature: f._id, requests: f.requests, tokens: f.tokens, estimatedCostUsd: money(f.cost) })),
    byProvider: byProvider.map((p) => ({
      provider: p._id.provider,
      model: p._id.model,
      requests: p.requests,
      errorRate: p.requests ? Math.round((p.errors / p.requests) * 100) : 0,
      fallbacks: p.fallbacks,
      avgLatencyMs: Math.round(p.latency),
      estimatedCostUsd: money(p.cost),
    })),
    topUsers: topUsers.map((u) => ({
      user: u._id,
      name: (u as unknown as { user: { name: string }[] }).user[0]?.name ?? 'Deleted user',
      requests: u.requests,
      tokens: u.tokens,
    })),
  };
}
