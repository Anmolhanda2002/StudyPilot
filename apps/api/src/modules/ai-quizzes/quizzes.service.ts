import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { logger } from '../../core/logger.js';
import { toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, toObjectId } from '../../core/tenancy.js';
import { enqueue, registerProcessor } from '../../infra/queue.js';
import { storage } from '../../infra/storage.js';
import { getStudyText } from '../courses/courses.service.js';
import { getDocumentText, retrieve } from '../documents/documents.service.js';
import { notify } from '../notifications/notifications.service.js';
import { recordStudyActivity } from '../performance/learning-stats.service.js';
import { gradeAnswer, recordTopicResults, round2 } from '../performance/scoring.js';
import { QuestionBankModel, QuestionModel } from '../question-bank/question.models.js';
import { toAttemptQuestion, toReviewQuestion } from '../question-bank/question.serializer.js';
import { getRolePermissions } from '../roles/roles.service.js';
import { consumeAiRequest } from '../subscriptions/usage.service.js';
import { UserModel } from '../users/user.model.js';
import { generateQuestions } from './question-generator.js';
import { QuizAttemptModel, QuizModel } from './quiz.models.js';
import type { AnswerInput, GenerateQuizInput, ListQuizzesQuery } from './quizzes.validators.js';

/** Grace period after a timed quiz's deadline for in-flight submissions. */
const GRACE_MS = 30_000;

/**
 * Custom quiz text is held in object storage only until generation finishes (the worker may be a
 * separate process); the quiz record keeps just its hash.
 */
const textKey = (quizId: string) => `tmp/quiz-text/${quizId}`;
const dropText = (quizId: string) => storage.delete(textKey(quizId)).catch(() => undefined);

function defaultTitle(input: GenerateQuizInput): string {
  const s = input.source;
  if (s.type === 'topic') return `Quiz: ${s.topic}`;
  if (s.type === 'text') return 'Quiz from my notes';
  if (s.type === 'pyq') return 'Previous year questions';
  return 'Practice quiz';
}

// ===================================================================== generation

export async function createQuiz(auth: AuthContext, input: GenerateQuizInput, requestId?: string) {
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  const s = input.source;
  const usesAi = s.type !== 'question_bank' && s.type !== 'pyq';
  if (usesAi) await consumeAiRequest(auth);

  // Validate access to the source up front so the caller gets a clear 404 instead of a failed job.
  let title = input.title;
  if (s.type === 'document') title ??= `Quiz: ${(await getDocumentText(auth, s.document!, 100)).doc.title}`;
  if (s.type === 'chapter' || s.type === 'subject') {
    title ??= `Quiz: ${(await getStudyText(auth, { ...(s.chapter ? { chapter: s.chapter } : {}), ...(s.subject ? { subject: s.subject } : {}) }, 100)).title}`;
  }

  const quiz = await QuizModel.create({
    owner: auth.userId,
    organization: auth.organizationId,
    title: title ?? defaultTitle(input),
    source: {
      type: s.type,
      document: s.document ?? null,
      subject: s.subject ?? null,
      chapter: s.chapter ?? null,
      topic: s.topic ?? null,
      textHash: s.text ? createHash('sha256').update(s.text).digest('hex') : null,
    },
    config: {
      numQuestions: input.numQuestions,
      difficulty: input.difficulty,
      questionTypes: input.questionTypes,
      language: input.language,
      timeLimitMinutes: input.timeLimitMinutes ?? null,
      negativeMarking: input.negativeMarking,
      includeExplanations: input.includeExplanations,
    },
    status: 'generating',
  });

  if (!usesAi) {
    await assembleFromBank(auth, quiz, input);
    return quiz.toObject({ versionKey: false });
  }
  if (s.text) await storage.put(textKey(String(quiz._id)), Buffer.from(s.text, 'utf8'), 'text/plain');
  const jobId = await enqueue('quiz.generate', { quizId: String(quiz._id) }, { attempts: 2 });
  quiz.set('generation.jobId', jobId);
  if (requestId) logger.debug({ requestId, quizId: String(quiz._id) }, 'Quiz generation queued');
  await quiz.save();
  return quiz.toObject({ versionKey: false });
}

/** Builds a quiz from approved existing questions (question banks / PYQs). No AI involved. */
async function assembleFromBank(auth: AuthContext, quiz: InstanceType<typeof QuizModel>, input: GenerateQuizInput) {
  const s = input.source;
  const match: Record<string, unknown> = { status: 'approved', owner: null, deletedAt: null };
  if (s.type === 'question_bank') {
    const bank = await QuestionBankModel.findOne({
      _id: new Types.ObjectId(s.bank!),
      ...(isPlatformScope(auth) ? {} : { $or: [{ organization: auth.organizationId }, { visibility: 'public' }] }),
      visibility: { $ne: 'private' },
    }).lean();
    if (!bank) {
      await QuizModel.deleteOne({ _id: quiz._id });
      throw AppError.notFound('Question bank');
    }
    match.bank = bank._id;
  } else {
    match.source = 'pyq';
    match.organization = auth.organizationId;
    if (s.examination) match.examinations = new Types.ObjectId(s.examination);
  }
  if (input.difficulty !== 'mixed') match.difficulty = input.difficulty;
  match.type = { $in: input.questionTypes };
  const picked = await QuestionModel.aggregate<{ _id: Types.ObjectId }>([
    { $match: match },
    { $sample: { size: input.numQuestions } },
    { $project: { _id: 1 } },
  ]);
  if (picked.length === 0) {
    await QuizModel.deleteOne({ _id: quiz._id });
    throw AppError.validation([{ path: 'source', message: 'No approved questions match these settings' }]);
  }
  quiz.questions = picked.map((p) => p._id);
  quiz.status = 'ready';
  await quiz.save();
}

export async function runQuizGeneration(quizId: string, attempt: number, maxAttempts: number) {
  const quiz = await QuizModel.findById(quizId);
  if (!quiz || quiz.status !== 'generating') return;
  const user = await UserModel.findById(quiz.owner, { role: 1, organization: 1 }).lean();
  if (!user) return;
  // Rebuild the owner's auth context so source access is checked exactly as for a request.
  const auth: AuthContext = {
    userId: quiz.owner,
    role: user.role as AuthContext['role'],
    organizationId: user.organization,
    permissions: await getRolePermissions(user.role as AuthContext['role']),
    sessionId: 'job',
  };

  try {
    const s = quiz.source!;
    let context = '';
    let hint = quiz.title.replace(/^Quiz:\s*/, '');
    let topics: string[] = [];
    let subject: Types.ObjectId | null = null;
    let chapter: Types.ObjectId | null = null;
    let document: Types.ObjectId | null = null;

    if (s.type === 'document' && s.document) {
      const { doc, text } = await getDocumentText(auth, String(s.document), 20_000);
      context = text;
      hint = doc.title;
      document = doc._id;
    } else if ((s.type === 'chapter' || s.type === 'subject') && (s.chapter || s.subject)) {
      const st = await getStudyText(auth, {
        ...(s.chapter ? { chapter: String(s.chapter) } : {}),
        ...(s.subject ? { subject: String(s.subject) } : {}),
      });
      context = st.text;
      hint = st.title;
      topics = st.topics;
      subject = st.subject;
      chapter = s.chapter ?? null;
    } else if (s.type === 'topic' && s.topic) {
      hint = s.topic;
      const hits = await retrieve(auth, s.topic, { limit: 8 });
      context = hits.map((h) => h.text).join('\n\n');
    } else if (s.type === 'text') {
      context = await storage
        .get(textKey(quizId))
        .then((b) => b.toString('utf8'))
        .catch(() => '');
      if (!context) throw new Error('The quiz text is no longer available; please generate again');
    }

    const cfg = quiz.config!;
    const result = await generateQuestions(
      { feature: 'quiz', userId: quiz.owner, organizationId: quiz.organization },
      {
        context,
        subjectHint: hint,
        numQuestions: cfg.numQuestions,
        difficulty: cfg.difficulty ?? 'medium',
        questionTypes: cfg.questionTypes?.length ? cfg.questionTypes : ['mcq_single'],
        language: cfg.language ?? 'en',
        includeExplanations: cfg.includeExplanations ?? true,
        topics,
      },
    );
    if (result.questions.length === 0) throw new Error('The AI did not produce any valid questions');

    const created = await QuestionModel.insertMany(
      result.questions.map((q) => ({
        ...q,
        difficulty: q.difficulty ?? (cfg.difficulty === 'mixed' ? 'medium' : cfg.difficulty),
        topic: q.topic ?? hint.slice(0, 150),
        language: cfg.language,
        marks: 1,
        negativeMarks: cfg.negativeMarking ?? 0,
        source: 'ai',
        status: 'approved',
        subject,
        chapter,
        ai: { provider: result.provider, model: result.model, sourceDocument: document },
        owner: quiz.owner,
        organization: quiz.organization,
        createdBy: quiz.owner,
      })),
    );
    quiz.questions = created.map((q) => q._id);
    quiz.status = 'ready';
    quiz.set('generation.provider', result.provider);
    quiz.set('generation.model', result.model);
    quiz.set('generation.rejectedCount', result.rejected);
    await quiz.save();
    await dropText(quizId);
    await notify({
      user: quiz.owner,
      organization: quiz.organization,
      type: 'quiz_ready',
      title: 'Your quiz is ready',
      body: `"${quiz.title}" has ${created.length} questions.`,
      data: { route: `/quizzes/${quizId}` },
    });
  } catch (err) {
    if (attempt < maxAttempts) throw err;
    logger.warn({ err, quizId }, 'Quiz generation failed');
    quiz.status = 'failed';
    quiz.set('generation.error', ((err as Error).message ?? 'Generation failed').slice(0, 1000));
    await quiz.save();
    await dropText(quizId);
  }
}

registerProcessor('quiz.generate', async ({ quizId }, ctx) => runQuizGeneration(quizId, ctx.attempt, ctx.maxAttempts));

// ===================================================================== reading

export async function listQuizzes(auth: AuthContext, query: ListQuizzesQuery) {
  const filter: Record<string, unknown> = { owner: auth.userId };
  if (query.status) filter.status = query.status;
  const [items, total] = await Promise.all([
    QuizModel.find(filter, { __v: 0 }).sort({ createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    QuizModel.countDocuments(filter),
  ]);
  const ids = items.map((q) => q._id);
  const best = await QuizAttemptModel.aggregate<{ _id: Types.ObjectId; attempts: number; bestAccuracy: number | null }>([
    { $match: { quiz: { $in: ids }, user: auth.userId, status: { $ne: 'in_progress' } } },
    { $group: { _id: '$quiz', attempts: { $sum: 1 }, bestAccuracy: { $max: '$result.accuracy' } } },
  ]);
  const byQuiz = new Map(best.map((b) => [String(b._id), b]));
  return {
    items: items.map((q) => ({
      ...q,
      questionCount: q.questions.length,
      questions: undefined,
      attempts: byQuiz.get(String(q._id))?.attempts ?? 0,
      bestAccuracy: byQuiz.get(String(q._id))?.bestAccuracy ?? null,
    })),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

async function loadQuiz(auth: AuthContext, id: string) {
  const quiz = await QuizModel.findOne({ _id: toObjectId(id, 'Quiz'), owner: auth.userId });
  if (!quiz) throw AppError.notFound('Quiz');
  return quiz;
}

export async function getQuiz(auth: AuthContext, id: string) {
  const quiz = await loadQuiz(auth, id);
  const o = quiz.toObject({ versionKey: false });
  return { ...o, questionCount: o.questions.length, questions: undefined };
}

export async function deleteQuiz(auth: AuthContext, id: string) {
  const quiz = await loadQuiz(auth, id);
  quiz.set({ deletedAt: new Date() });
  await quiz.save();
}

// ===================================================================== attempts

export async function startAttempt(auth: AuthContext, quizId: string) {
  const quiz = await loadQuiz(auth, quizId);
  if (quiz.status !== 'ready') throw AppError.conflict(quiz.status === 'generating' ? 'The quiz is still being generated' : 'This quiz failed to generate');

  // Resume an unfinished, unexpired attempt instead of starting a parallel one.
  const existing = await QuizAttemptModel.findOne({ quiz: quiz._id, user: auth.userId, status: 'in_progress' });
  if (existing && (!existing.expiresAt || existing.expiresAt.getTime() + GRACE_MS > Date.now())) {
    return attemptView(existing, quiz);
  }
  if (existing) await finalizeAttempt(existing, quiz, undefined, true);

  const limit = quiz.config?.timeLimitMinutes;
  const attempt = await QuizAttemptModel.create({
    quiz: quiz._id,
    user: auth.userId,
    organization: quiz.organization,
    startedAt: new Date(),
    expiresAt: limit ? new Date(Date.now() + limit * 60_000) : null,
    answers: quiz.questions.map((q) => ({ question: q, selectedOptionKeys: [] })),
  });
  return attemptView(attempt, quiz);
}

async function attemptView(attempt: InstanceType<typeof QuizAttemptModel>, quiz: InstanceType<typeof QuizModel>) {
  const questions = await QuestionModel.find({ _id: { $in: quiz.questions } }).setOptions({ withDeleted: true }).lean();
  const byId = new Map(questions.map((q) => [String(q._id), q]));
  const ordered = quiz.questions.map((id) => byId.get(String(id))).filter((q) => q !== undefined);
  const submitted = attempt.status !== 'in_progress';
  return {
    attempt: {
      _id: attempt._id,
      quiz: quiz._id,
      title: quiz.title,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      answers: attempt.answers.map((a) => ({
        question: a.question,
        selectedOptionKeys: a.selectedOptionKeys,
        timeSpentSeconds: a.timeSpentSeconds,
        ...(submitted ? { isCorrect: a.isCorrect, marksAwarded: a.marksAwarded } : {}),
      })),
      result: submitted ? attempt.result : null,
    },
    questions: ordered.map((q) => (submitted ? toReviewQuestion(q) : toAttemptQuestion(q))),
  };
}

async function loadAttempt(auth: AuthContext, id: string) {
  const attempt = await QuizAttemptModel.findOne({ _id: toObjectId(id, 'Attempt'), user: auth.userId });
  if (!attempt) throw AppError.notFound('Attempt');
  const quiz = await QuizModel.findById(attempt.quiz).setOptions({ withDeleted: true });
  if (!quiz) throw AppError.notFound('Quiz');
  return { attempt, quiz };
}

function applyAnswers(attempt: InstanceType<typeof QuizAttemptModel>, answers: AnswerInput[]) {
  const index = new Map(attempt.answers.map((a, i) => [String(a.question), i]));
  for (const a of answers) {
    const i = index.get(a.question);
    if (i === undefined) continue; // ignore questions that are not part of this attempt
    attempt.set(`answers.${i}.selectedOptionKeys`, [...new Set(a.selectedOptionKeys)]);
    if (a.timeSpentSeconds !== undefined) attempt.set(`answers.${i}.timeSpentSeconds`, a.timeSpentSeconds);
  }
}

const isExpired = (attempt: InstanceType<typeof QuizAttemptModel>) =>
  Boolean(attempt.expiresAt && attempt.expiresAt.getTime() + GRACE_MS < Date.now());

export async function saveAnswers(auth: AuthContext, attemptId: string, answers: AnswerInput[]) {
  const { attempt } = await loadAttempt(auth, attemptId);
  if (attempt.status !== 'in_progress') throw AppError.conflict('This attempt has already been submitted');
  if (isExpired(attempt)) throw AppError.conflict('Time is up for this attempt; submit it to see your result');
  applyAnswers(attempt, answers);
  await attempt.save();
  return { saved: answers.length };
}

/** Grades an attempt on the server. Late answers (after the deadline) are ignored. */
async function finalizeAttempt(
  attempt: InstanceType<typeof QuizAttemptModel>,
  quiz: InstanceType<typeof QuizModel>,
  answers: AnswerInput[] | undefined,
  expired: boolean,
) {
  if (answers && !expired) applyAnswers(attempt, answers);
  const questions = await QuestionModel.find({ _id: { $in: attempt.answers.map((a) => a.question) } })
    .setOptions({ withDeleted: true })
    .lean();
  const byId = new Map(questions.map((q) => [String(q._id), q]));
  const negative = quiz.config?.negativeMarking ?? 0;

  let score = 0;
  let maxScore = 0;
  let correct = 0;
  let incorrect = 0;
  let unattempted = 0;
  const topicResults: { topic?: string | null; subject?: Types.ObjectId | null; correct: boolean }[] = [];
  attempt.answers.forEach((a, i) => {
    const q = byId.get(String(a.question));
    if (!q) return;
    const marks = q.marks ?? 1;
    maxScore += marks;
    const grade = gradeAnswer(q, a.selectedOptionKeys, marks, q.negativeMarks || negative);
    attempt.set(`answers.${i}.isCorrect`, grade.isCorrect);
    attempt.set(`answers.${i}.marksAwarded`, grade.marks);
    score += grade.marks;
    if (grade.status === 'correct') correct += 1;
    else if (grade.status === 'incorrect') incorrect += 1;
    else unattempted += 1;
    if (grade.status !== 'unattempted') topicResults.push({ topic: q.topic, subject: q.subject, correct: grade.status === 'correct' });
  });

  const now = new Date();
  const end = expired && attempt.expiresAt ? attempt.expiresAt : now;
  const timeSpentSeconds = Math.max(0, Math.round((end.getTime() - attempt.startedAt.getTime()) / 1000));
  attempt.status = expired ? 'expired' : 'submitted';
  attempt.submittedAt = now;
  attempt.set('result', {
    score: round2(score),
    maxScore,
    correct,
    incorrect,
    unattempted,
    accuracy: correct + incorrect > 0 ? Math.round((correct / (correct + incorrect)) * 100) : 0,
    timeSpentSeconds,
  });
  await attempt.save();
  await recordTopicResults(attempt.user, attempt.organization, topicResults);
  await recordStudyActivity(attempt.user, Math.max(1, Math.round(timeSpentSeconds / 60)));
}

export async function submitAttempt(auth: AuthContext, attemptId: string, answers: AnswerInput[] | undefined) {
  const { attempt, quiz } = await loadAttempt(auth, attemptId);
  if (attempt.status !== 'in_progress') throw AppError.conflict('This attempt has already been submitted');
  await finalizeAttempt(attempt, quiz, answers, isExpired(attempt));
  return attemptView(attempt, quiz);
}

export async function getAttempt(auth: AuthContext, attemptId: string) {
  const { attempt, quiz } = await loadAttempt(auth, attemptId);
  return attemptView(attempt, quiz);
}

export async function listAttempts(auth: AuthContext, query: { page: number; limit: number; quiz?: string }) {
  const filter: Record<string, unknown> = { user: auth.userId };
  if (query.quiz) filter.quiz = new Types.ObjectId(query.quiz);
  const [items, total] = await Promise.all([
    QuizAttemptModel.find(filter, { answers: 0, __v: 0 })
      .populate('quiz', 'title')
      .sort({ createdAt: -1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    QuizAttemptModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

/** Sweeper: grade quiz attempts whose deadline passed long ago. */
export async function expireStaleQuizAttempts(): Promise<number> {
  const stale = await QuizAttemptModel.find({
    status: 'in_progress',
    expiresAt: { $ne: null, $lt: new Date(Date.now() - GRACE_MS) },
  }).limit(200);
  for (const attempt of stale) {
    const quiz = await QuizModel.findById(attempt.quiz).setOptions({ withDeleted: true });
    if (quiz) await finalizeAttempt(attempt, quiz, undefined, true);
  }
  return stale.length;
}
