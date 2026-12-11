import { Types } from 'mongoose';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { logger } from '../../core/logger.js';
import { escapeRegex, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, orgScope, toObjectId } from '../../core/tenancy.js';
import { generateText } from '../ai-providers/ai.service.js';
import { resolveVisibleExaminations } from '../examinations/examinations.service.js';
import { notify } from '../notifications/notifications.service.js';
import { recordStudyActivity } from '../performance/learning-stats.service.js';
import { gradeAnswer, recordTopicResults, round2 } from '../performance/scoring.js';
import { QuestionModel } from '../question-bank/question.models.js';
import { seededShuffle, toAttemptQuestion, toReviewQuestion } from '../question-bank/question.serializer.js';
import { ExamAttemptModel, MockExamModel } from './mock-exam.models.js';
import type {
  AutoBuildInput,
  CreateMockExamInput,
  ExamAnswerInput,
  ListMockExamsQuery,
  UpdateMockExamInput,
} from './mock-exams.validators.js';

const GRACE_MS = 30_000;
type Exam = InstanceType<typeof MockExamModel>;
type Attempt = InstanceType<typeof ExamAttemptModel>;

// ===================================================================== staff: authoring

function writeOrg(auth: AuthContext): Types.ObjectId {
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  return auth.organizationId;
}

/** Every question must be approved and belong to the exam's organization. */
async function validateSections(sections: CreateMockExamInput['sections'], organization: Types.ObjectId) {
  const all = sections.flatMap((s) => s.questions);
  const unique = new Set(all);
  if (unique.size !== all.length) throw AppError.validation([{ path: 'sections', message: 'A question appears more than once' }]);
  const found = await QuestionModel.countDocuments({
    _id: { $in: [...unique].map((id) => new Types.ObjectId(id)) },
    organization,
    owner: null,
    status: 'approved',
  });
  if (found !== unique.size) {
    throw AppError.validation([{ path: 'sections', message: 'All questions must be approved questions from your organization' }]);
  }
  return sections.reduce((sum, s) => sum + s.questions.length * s.marksPerQuestion, 0);
}

export async function createMockExam(auth: AuthContext, input: CreateMockExamInput) {
  const organization = writeOrg(auth);
  const totalMarks = await validateSections(input.sections, organization);
  const [examination] = await resolveVisibleExaminations(auth, input.examination ? [input.examination] : [], 'examination');
  const exam = await MockExamModel.create({
    ...input,
    examination: examination ?? null,
    totalMarks,
    status: 'draft',
    organization,
    createdBy: auth.userId,
  });
  return exam.toObject({ versionKey: false });
}

export async function autoBuildMockExam(auth: AuthContext, input: AutoBuildInput) {
  const organization = writeOrg(auth);
  const used = new Set<string>();
  const sections: CreateMockExamInput['sections'] = [];
  for (const s of input.sections) {
    const match: Record<string, unknown> = { organization, owner: null, status: 'approved', deletedAt: null };
    if (s.bank) match.bank = new Types.ObjectId(s.bank);
    if (s.subject) match.subject = new Types.ObjectId(s.subject);
    if (s.difficulty !== 'mixed') match.difficulty = s.difficulty;
    if (used.size) match._id = { $nin: [...used].map((id) => new Types.ObjectId(id)) };
    const picked = await QuestionModel.aggregate<{ _id: Types.ObjectId }>([{ $match: match }, { $sample: { size: s.count } }, { $project: { _id: 1 } }]);
    if (picked.length < s.count) {
      throw AppError.validation([{ path: 'sections', message: `Only ${picked.length} matching approved questions for "${s.name}" (needed ${s.count})` }]);
    }
    picked.forEach((p) => used.add(String(p._id)));
    sections.push({
      name: s.name,
      subject: s.subject ?? null,
      questions: picked.map((p) => String(p._id)),
      marksPerQuestion: s.marksPerQuestion,
      negativeMarksPerQuestion: s.negativeMarksPerQuestion,
    });
  }
  return createMockExam(auth, {
    title: input.title,
    durationMinutes: input.durationMinutes,
    examination: input.examination ?? null,
    sections,
    maxAttempts: 1,
    shuffleQuestions: false,
    shuffleOptions: false,
    showResultsImmediately: true,
    visibility: 'organization',
  });
}

export async function listManagedExams(auth: AuthContext, query: ListMockExamsQuery) {
  const filter: Record<string, unknown> = { ...orgScope(auth) };
  if (query.status) filter.status = query.status;
  if (query.examination) filter.examination = new Types.ObjectId(query.examination);
  if (query.search) filter.title = { $regex: escapeRegex(query.search), $options: 'i' };
  const [items, total] = await Promise.all([
    MockExamModel.find(filter, { 'sections.questions': 0, __v: 0 }).sort({ createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    MockExamModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

async function loadManagedExam(auth: AuthContext, id: string) {
  const exam = await MockExamModel.findOne({ _id: toObjectId(id, 'Mock exam'), ...orgScope(auth) });
  if (!exam) throw AppError.notFound('Mock exam');
  return exam;
}

export async function getManagedExam(auth: AuthContext, id: string) {
  const exam = await loadManagedExam(auth, id);
  await exam.populate('sections.questions', 'stem type difficulty topic options correctOptionKeys');
  return exam.toObject({ versionKey: false });
}

export async function updateMockExam(auth: AuthContext, id: string, input: UpdateMockExamInput) {
  const exam = await loadManagedExam(auth, id);
  const hasAttempts = await ExamAttemptModel.exists({ mockExam: exam._id });
  const structural = ['sections', 'durationMinutes', 'shuffleQuestions'].some((k) => k in input);
  if (hasAttempts && structural) {
    throw AppError.conflict('Questions and timing cannot change after students have attempted this exam; duplicate it instead');
  }
  const { examination, sections, ...rest } = input;
  exam.set(rest);
  if (sections) {
    exam.totalMarks = await validateSections(sections, exam.organization);
    exam.set('sections', sections);
  }
  if (examination !== undefined) {
    const [ex] = await resolveVisibleExaminations(auth, examination ? [examination] : [], 'examination');
    exam.examination = ex ?? null;
  }
  if (exam.status === 'published' && exam.sections.length === 0) throw AppError.validation([{ path: 'sections', message: 'Add questions before publishing' }]);
  await exam.save();
  return exam.toObject({ versionKey: false });
}

export async function deleteMockExam(auth: AuthContext, id: string) {
  const exam = await loadManagedExam(auth, id);
  exam.set({ deletedAt: new Date(), status: 'archived' });
  await exam.save();
}

// ===================================================================== students: taking exams

function studentScope(auth: AuthContext): Record<string, unknown> {
  if (isPlatformScope(auth)) return { status: 'published' };
  return { status: 'published', $or: [{ visibility: 'public' }, { organization: auth.organizationId }] };
}

export async function listAvailableExams(auth: AuthContext, query: ListMockExamsQuery) {
  const now = new Date();
  const and: Record<string, unknown>[] = [studentScope(auth), { $or: [{ availableUntil: null }, { availableUntil: { $gte: now } }] }];
  if (query.examination) and.push({ examination: new Types.ObjectId(query.examination) });
  if (query.search) and.push({ title: { $regex: escapeRegex(query.search), $options: 'i' } });
  const filter = { $and: and };
  const [items, total] = await Promise.all([
    MockExamModel.find(filter, { 'sections.questions': 0, __v: 0 })
      .populate('examination', 'name shortName')
      .sort({ availableFrom: 1, createdAt: -1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    MockExamModel.countDocuments(filter),
  ]);
  const attempts = await ExamAttemptModel.aggregate<{ _id: Types.ObjectId; used: number; best: number | null; inProgress: number }>([
    { $match: { user: auth.userId, mockExam: { $in: items.map((i) => i._id) } } },
    {
      $group: {
        _id: '$mockExam',
        used: { $sum: 1 },
        best: { $max: '$result.score' },
        inProgress: { $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] } },
      },
    },
  ]);
  const by = new Map(attempts.map((a) => [String(a._id), a]));
  return {
    items: items.map((e) => {
      const a = by.get(String(e._id));
      return {
        ...e,
        questionCount: 0,
        attemptsUsed: a?.used ?? 0,
        bestScore: a?.best ?? null,
        hasAttemptInProgress: (a?.inProgress ?? 0) > 0,
        isOpen: !e.availableFrom || e.availableFrom <= now,
      };
    }),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

async function loadAvailableExam(auth: AuthContext, id: string | Types.ObjectId, includeClosed = false) {
  const _id = typeof id === 'string' ? toObjectId(id, 'Mock exam') : id;
  const exam = await MockExamModel.findOne({ $and: [{ _id }, includeClosed ? {} : studentScope(auth)] }).setOptions({ withDeleted: includeClosed });
  if (!exam) throw AppError.notFound('Mock exam');
  return exam;
}

export async function getExamOverview(auth: AuthContext, id: string) {
  const exam = await loadAvailableExam(auth, id);
  await exam.populate('examination', 'name shortName');
  const attempts = await ExamAttemptModel.find({ mockExam: exam._id, user: auth.userId }, { answers: 0, questionOrder: 0 })
    .sort({ attemptNumber: 1 })
    .lean();
  const o = exam.toObject({ versionKey: false });
  return {
    ...o,
    sections: o.sections.map((s) => ({
      _id: s._id,
      name: s.name,
      questionCount: s.questions.length,
      marksPerQuestion: s.marksPerQuestion,
      negativeMarksPerQuestion: s.negativeMarksPerQuestion,
      sectionTimeLimitMinutes: s.sectionTimeLimitMinutes,
    })),
    questionCount: o.sections.reduce((n, s) => n + s.questions.length, 0),
    attempts: attempts.map((a) => ({
      _id: a._id,
      attemptNumber: a.attemptNumber,
      status: a.status,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      score: resultsVisible(exam) ? (a.result?.score ?? null) : null,
    })),
    attemptsRemaining: Math.max(0, exam.maxAttempts - attempts.length),
  };
}

function resultsVisible(exam: Exam): boolean {
  return exam.showResultsImmediately || Boolean(exam.availableUntil && exam.availableUntil < new Date());
}

export async function startExamAttempt(auth: AuthContext, examId: string) {
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  const exam = await loadAvailableExam(auth, examId);
  const now = new Date();
  if (exam.availableFrom && exam.availableFrom > now) throw AppError.conflict('This exam has not opened yet');
  if (exam.availableUntil && exam.availableUntil < now) throw AppError.conflict('This exam has closed');

  const inProgress = await ExamAttemptModel.findOne({ mockExam: exam._id, user: auth.userId, status: 'in_progress' });
  if (inProgress) {
    if (inProgress.expiresAt.getTime() + GRACE_MS > Date.now()) return attemptView(inProgress, exam);
    await evaluateAttempt(inProgress, exam, undefined, true);
  }
  const used = await ExamAttemptModel.countDocuments({ mockExam: exam._id, user: auth.userId });
  if (used >= exam.maxAttempts) throw AppError.conflict('You have used all attempts for this exam');

  const order: Types.ObjectId[] = [];
  const answers: { question: Types.ObjectId; section: Types.ObjectId }[] = [];
  for (const section of exam.sections) {
    const qs = exam.shuffleQuestions ? seededShuffle(section.questions, `${String(auth.userId)}:${used}`) : section.questions;
    for (const q of qs) {
      order.push(q);
      answers.push({ question: q, section: section._id });
    }
  }
  // Never let the deadline exceed the exam's closing time.
  let expiresAt = new Date(now.getTime() + exam.durationMinutes * 60_000);
  if (exam.availableUntil && exam.availableUntil < expiresAt) expiresAt = exam.availableUntil;

  try {
    const attempt = await ExamAttemptModel.create({
      mockExam: exam._id,
      user: auth.userId,
      organization: auth.organizationId,
      attemptNumber: used + 1,
      startedAt: now,
      expiresAt,
      questionOrder: order,
      answers,
    });
    return attemptView(attempt, exam);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw AppError.conflict('An attempt was just started; reload to continue it');
    throw err;
  }
}

async function attemptView(attempt: Attempt, exam: Exam) {
  const finished = attempt.status !== 'in_progress';
  const visible = finished && resultsVisible(exam);
  const questions = await QuestionModel.find({ _id: { $in: attempt.questionOrder } }).setOptions({ withDeleted: true }).lean();
  const byId = new Map(questions.map((q) => [String(q._id), q]));
  const sectionOf = new Map(attempt.answers.map((a) => [String(a.question), String(a.section)]));
  const sectionMeta = new Map(exam.sections.map((s) => [String(s._id), s]));

  return {
    attempt: {
      _id: attempt._id,
      mockExam: exam._id,
      title: exam.title,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      serverTime: new Date(),
      remainingSeconds: finished ? 0 : Math.max(0, Math.round((attempt.expiresAt.getTime() - Date.now()) / 1000)),
      answers: attempt.answers.map((a) => ({
        question: a.question,
        section: a.section,
        selectedOptionKeys: a.selectedOptionKeys,
        markedForReview: a.markedForReview,
        visited: a.visited,
        timeSpentSeconds: a.timeSpentSeconds,
        ...(visible ? { isCorrect: a.isCorrect, marksAwarded: a.marksAwarded } : {}),
      })),
      result: visible ? attempt.result : null,
      resultPending: finished && !visible,
    },
    sections: exam.sections.map((s) => ({ _id: s._id, name: s.name, marksPerQuestion: s.marksPerQuestion, negativeMarksPerQuestion: s.negativeMarksPerQuestion })),
    questions: attempt.questionOrder
      .map((id, index) => {
        const q = byId.get(String(id));
        if (!q) return null;
        const section = sectionMeta.get(sectionOf.get(String(id)) ?? '');
        const base = visible
          ? toReviewQuestion(q)
          : toAttemptQuestion(q, exam.shuffleOptions ? String(attempt._id) : undefined);
        return {
          ...base,
          index: index + 1,
          section: section?._id ?? null,
          marks: section?.marksPerQuestion ?? 1,
          negativeMarks: section?.negativeMarksPerQuestion ?? 0,
        };
      })
      .filter((q) => q !== null),
  };
}

async function loadOwnAttempt(auth: AuthContext, id: string) {
  const attempt = await ExamAttemptModel.findOne({ _id: toObjectId(id, 'Attempt'), user: auth.userId });
  if (!attempt) throw AppError.notFound('Attempt');
  const exam = await loadAvailableExam(auth, attempt.mockExam, true);
  return { attempt, exam };
}

function applyExamAnswers(attempt: Attempt, answers: ExamAnswerInput[]) {
  const index = new Map(attempt.answers.map((a, i) => [String(a.question), i]));
  const now = new Date();
  for (const a of answers) {
    const i = index.get(a.question);
    if (i === undefined) continue;
    if (a.selectedOptionKeys !== undefined) {
      attempt.set(`answers.${i}.selectedOptionKeys`, [...new Set(a.selectedOptionKeys)]);
      attempt.set(`answers.${i}.answeredAt`, a.selectedOptionKeys.length ? now : null);
    }
    if (a.markedForReview !== undefined) attempt.set(`answers.${i}.markedForReview`, a.markedForReview);
    if (a.visited !== undefined) attempt.set(`answers.${i}.visited`, a.visited);
    if (a.timeSpentSeconds !== undefined) attempt.set(`answers.${i}.timeSpentSeconds`, a.timeSpentSeconds);
  }
}

const expired = (attempt: Attempt) => attempt.expiresAt.getTime() + GRACE_MS < Date.now();

export async function getExamAttempt(auth: AuthContext, id: string) {
  const { attempt, exam } = await loadOwnAttempt(auth, id);
  if (attempt.status === 'in_progress' && expired(attempt)) await evaluateAttempt(attempt, exam, undefined, true);
  return attemptView(attempt, exam);
}

export async function saveExamAnswers(auth: AuthContext, id: string, answers: ExamAnswerInput[]) {
  const { attempt, exam } = await loadOwnAttempt(auth, id);
  if (attempt.status !== 'in_progress') throw AppError.conflict('This attempt has already been submitted');
  if (expired(attempt)) {
    await evaluateAttempt(attempt, exam, undefined, true);
    throw AppError.conflict('Time is up. Your attempt was submitted automatically with the answers saved so far.');
  }
  applyExamAnswers(attempt, answers);
  await attempt.save();
  return { saved: answers.length, remainingSeconds: Math.max(0, Math.round((attempt.expiresAt.getTime() - Date.now()) / 1000)) };
}

export async function submitExamAttempt(auth: AuthContext, id: string, answers: ExamAnswerInput[] | undefined) {
  const { attempt, exam } = await loadOwnAttempt(auth, id);
  if (attempt.status !== 'in_progress') throw AppError.conflict('This attempt has already been submitted');
  await evaluateAttempt(attempt, exam, answers, expired(attempt));
  return attemptView(attempt, exam);
}

/**
 * Grades an attempt entirely on the server, with section marking schemes, then computes
 * section and topic breakdowns. Late answers (after the deadline + grace) are discarded.
 */
async function evaluateAttempt(attempt: Attempt, exam: Exam, answers: ExamAnswerInput[] | undefined, auto: boolean) {
  if (answers && !auto) applyExamAnswers(attempt, answers);
  const questions = await QuestionModel.find({ _id: { $in: attempt.questionOrder } }).setOptions({ withDeleted: true }).lean();
  const byId = new Map(questions.map((q) => [String(q._id), q]));
  const sections = new Map(exam.sections.map((s) => [String(s._id), s]));

  type Bucket = { key: string; label: string; score: number; maxScore: number; correct: number; incorrect: number; unattempted: number };
  const sectionScores = new Map<string, Bucket>();
  const topicScores = new Map<string, Bucket>();
  const bump = (map: Map<string, Bucket>, key: string, label: string, max: number, marks: number, status: string) => {
    const b = map.get(key) ?? { key, label, score: 0, maxScore: 0, correct: 0, incorrect: 0, unattempted: 0 };
    b.maxScore += max;
    b.score += marks;
    if (status === 'correct') b.correct += 1;
    else if (status === 'incorrect') b.incorrect += 1;
    else b.unattempted += 1;
    map.set(key, b);
  };

  let score = 0;
  let maxScore = 0;
  let correct = 0;
  let incorrect = 0;
  let unattempted = 0;
  const topicResults: { topic?: string | null; subject?: Types.ObjectId | null; correct: boolean }[] = [];

  attempt.answers.forEach((a, i) => {
    const q = byId.get(String(a.question));
    const section = sections.get(String(a.section));
    if (!q || !section) return;
    const marks = section.marksPerQuestion ?? 1;
    const grade = gradeAnswer(q, a.selectedOptionKeys, marks, section.negativeMarksPerQuestion ?? 0);
    attempt.set(`answers.${i}.isCorrect`, grade.isCorrect);
    attempt.set(`answers.${i}.marksAwarded`, grade.marks);
    score += grade.marks;
    maxScore += marks;
    if (grade.status === 'correct') correct += 1;
    else if (grade.status === 'incorrect') incorrect += 1;
    else unattempted += 1;
    bump(sectionScores, String(section._id), section.name, marks, grade.marks, grade.status);
    const topic = q.topic?.trim() || 'General';
    bump(topicScores, topic, topic, marks, grade.marks, grade.status);
    if (grade.status !== 'unattempted') topicResults.push({ topic: q.topic, subject: q.subject ?? section.subject, correct: grade.status === 'correct' });
  });

  const now = new Date();
  const end = auto ? new Date(Math.min(now.getTime(), attempt.expiresAt.getTime())) : now;
  const timeSpentSeconds = Math.max(0, Math.round((end.getTime() - attempt.startedAt.getTime()) / 1000));
  const roundBucket = (b: Bucket) => ({ ...b, score: round2(b.score) });
  attempt.status = auto ? 'auto_submitted' : 'submitted';
  attempt.submittedAt = now;
  attempt.set('result', {
    score: round2(score),
    maxScore,
    correct,
    incorrect,
    unattempted,
    accuracy: correct + incorrect ? Math.round((correct / (correct + incorrect)) * 100) : 0,
    timeSpentSeconds,
    passed: exam.passingMarks == null ? null : score >= exam.passingMarks,
    sectionScores: [...sectionScores.values()].map(roundBucket),
    topicScores: [...topicScores.values()].map(roundBucket).sort((a, b) => a.score / (a.maxScore || 1) - b.score / (b.maxScore || 1)),
    aiSuggestions: null,
  });
  await attempt.save();

  await recordTopicResults(attempt.user, attempt.organization, topicResults);
  await recordStudyActivity(attempt.user, Math.max(1, Math.round(timeSpentSeconds / 60)));
  await notify({
    user: attempt.user,
    organization: attempt.organization,
    type: 'exam_result',
    title: auto ? 'Your exam was auto-submitted' : 'Exam submitted',
    body: resultsVisible(exam)
      ? `${exam.title}: you scored ${round2(score)} / ${maxScore}.`
      : `${exam.title}: results will be published when the exam closes.`,
    data: { route: `/exams/attempts/${String(attempt._id)}` },
  });
  void writeSuggestions(attempt._id, exam.title);
}

/** Personalised improvement advice. Best effort; never blocks or fails a submission. */
async function writeSuggestions(attemptId: Types.ObjectId, title: string) {
  try {
    const attempt = await ExamAttemptModel.findById(attemptId);
    if (!attempt?.result) return;
    const r = attempt.result;
    const weak = r.topicScores.filter((t) => t.maxScore > 0 && t.score / t.maxScore < 0.6).slice(0, 5);
    const offline = () =>
      [
        `You answered ${r.correct} of ${r.correct + r.incorrect + r.unattempted} questions correctly (accuracy ${r.accuracy}%).`,
        weak.length ? `Focus next on: ${weak.map((w) => w.label).join(', ')}.` : 'No weak topics stood out. Keep practising full-length tests.',
        r.incorrect > r.correct / 2 && r.incorrect > 0
          ? 'You lost marks to wrong answers; with negative marking, skip questions you cannot narrow down to two options.'
          : '',
        r.unattempted > 0 ? `You left ${r.unattempted} questions unattempted; practise timed sections to improve speed.` : '',
      ]
        .filter(Boolean)
        .join(' ');
    const { data } = await generateText(
      { feature: 'recommendation', userId: attempt.user, organizationId: attempt.organization },
      [
        {
          role: 'system',
          content: 'You are an exam coach. Give the student 4–6 specific, encouraging bullet points to improve, based on the result data. Under 150 words. Markdown bullets only.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            exam: title,
            score: r.score,
            maxScore: r.maxScore,
            accuracy: r.accuracy,
            correct: r.correct,
            incorrect: r.incorrect,
            unattempted: r.unattempted,
            minutes: Math.round((r.timeSpentSeconds ?? 0) / 60),
            sections: r.sectionScores.map((s) => ({ name: s.label, score: s.score, max: s.maxScore })),
            weakTopics: weak.map((w) => w.label),
          }),
        },
      ],
      { maxTokens: 400, devFallback: offline },
    );
    await ExamAttemptModel.updateOne({ _id: attemptId }, { $set: { 'result.aiSuggestions': data.slice(0, 10_000) } });
  } catch (err) {
    logger.warn({ err, attemptId: String(attemptId) }, 'Failed to write exam suggestions');
  }
}

export async function getExamResult(auth: AuthContext, attemptId: string) {
  const view = await getExamAttempt(auth, attemptId);
  if (view.attempt.status === 'in_progress') throw AppError.conflict('This attempt is still in progress');
  if (!view.attempt.result) return { ...view, rank: null };
  const score = view.attempt.result.score ?? 0;
  const [better, total] = await Promise.all([
    ExamAttemptModel.countDocuments({ mockExam: view.attempt.mockExam, status: { $ne: 'in_progress' }, 'result.score': { $gt: score } }),
    ExamAttemptModel.countDocuments({ mockExam: view.attempt.mockExam, status: { $ne: 'in_progress' } }),
  ]);
  return {
    ...view,
    rank: { position: better + 1, outOf: total, percentile: total > 1 ? Math.round(((total - better - 1) / (total - 1)) * 100) : 100 },
  };
}

export async function listMyExamAttempts(auth: AuthContext, query: { page: number; limit: number }) {
  const filter = { user: auth.userId };
  const [items, total] = await Promise.all([
    ExamAttemptModel.find(filter, { answers: 0, questionOrder: 0, __v: 0 })
      .populate('mockExam', 'title totalMarks showResultsImmediately availableUntil')
      .sort({ createdAt: -1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    ExamAttemptModel.countDocuments(filter),
  ]);
  // Never leak scores for exams that reveal results only after they close.
  const safe = items.map((a) => {
    const exam = a.mockExam as unknown as { showResultsImmediately?: boolean; availableUntil?: Date | null } | null;
    const visible = !!exam && resultsVisible(exam as Exam);
    const finished = a.status !== 'in_progress';
    return visible || !finished ? { ...a, resultPending: false } : { ...a, result: null, resultPending: true };
  });
  return { items: safe, meta: buildPaginationMeta(query.page, query.limit, total) };
}

/** Sweeper: auto-submit attempts whose deadline passed (student closed the tab, lost network…). */
export async function autoSubmitExpiredAttempts(): Promise<number> {
  const stale = await ExamAttemptModel.find({ status: 'in_progress', expiresAt: { $lt: new Date(Date.now() - GRACE_MS) } }).limit(200);
  for (const attempt of stale) {
    const exam = await MockExamModel.findById(attempt.mockExam).setOptions({ withDeleted: true });
    if (exam) await evaluateAttempt(attempt, exam, undefined, true);
  }
  return stale.length;
}

// ===================================================================== staff analytics

export async function examAnalytics(auth: AuthContext, id: string) {
  const exam = await loadManagedExam(auth, id);
  const attempts = await ExamAttemptModel.find({ mockExam: exam._id, status: { $ne: 'in_progress' } }, { result: 1, answers: 1, user: 1 }).lean();
  const scores = attempts.map((a) => a.result?.score ?? 0);
  const n = scores.length;
  const mean = n ? scores.reduce((s, x) => s + x, 0) / n : 0;
  const sorted = [...scores].sort((a, b) => a - b);
  const median = n ? (n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2) : 0;
  const max = exam.totalMarks || 1;
  const bins = Array.from({ length: 10 }, (_, i) => ({ from: Math.round((i * max) / 10), to: Math.round(((i + 1) * max) / 10), count: 0 }));
  for (const s of scores) bins[Math.min(9, Math.max(0, Math.floor((s / max) * 10)))]!.count += 1;

  const perQuestion = new Map<string, { attempted: number; correct: number }>();
  for (const a of attempts) {
    for (const ans of a.answers) {
      const k = String(ans.question);
      const row = perQuestion.get(k) ?? { attempted: 0, correct: 0 };
      if (ans.selectedOptionKeys?.length) row.attempted += 1;
      if (ans.isCorrect) row.correct += 1;
      perQuestion.set(k, row);
    }
  }
  const qDocs = await QuestionModel.find({ _id: { $in: [...perQuestion.keys()].map((k) => new Types.ObjectId(k)) } }, { stem: 1, topic: 1 })
    .setOptions({ withDeleted: true })
    .lean();
  const stems = new Map(qDocs.map((q) => [String(q._id), q]));

  return {
    exam: { _id: exam._id, title: exam.title, totalMarks: exam.totalMarks, passingMarks: exam.passingMarks },
    attempts: n,
    uniqueStudents: new Set(attempts.map((a) => String(a.user))).size,
    averageScore: round2(mean),
    medianScore: round2(median),
    highestScore: n ? Math.max(...scores) : 0,
    passRate: exam.passingMarks == null || !n ? null : Math.round((scores.filter((s) => s >= exam.passingMarks!).length / n) * 100),
    distribution: bins,
    questions: [...perQuestion.entries()]
      .map(([id, r]) => ({
        question: id,
        stem: stems.get(id)?.stem?.slice(0, 200) ?? '',
        topic: stems.get(id)?.topic ?? null,
        attempted: r.attempted,
        correctRate: r.attempted ? Math.round((r.correct / r.attempted) * 100) : null,
      }))
      .sort((a, b) => (a.correctRate ?? 101) - (b.correctRate ?? 101)),
  };
}
