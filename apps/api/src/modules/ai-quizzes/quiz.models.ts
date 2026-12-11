import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';
import { DIFFICULTIES, QUESTION_TYPES } from '../question-bank/question.models.js';

const quizSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    source: {
      type: {
        type: String,
        enum: ['document', 'subject', 'chapter', 'topic', 'pyq', 'text', 'question_bank'],
        required: true,
      },
      document: { type: Schema.Types.ObjectId, ref: 'Document', default: null },
      subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
      chapter: { type: Schema.Types.ObjectId, ref: 'Chapter', default: null },
      topic: { type: String, maxlength: 150, default: null },
      // Hash of custom text instead of the text itself, to avoid duplicating large content.
      textHash: { type: String, default: null },
    },
    config: {
      numQuestions: { type: Number, required: true, min: 1, max: 100 },
      difficulty: { type: String, enum: [...DIFFICULTIES, 'mixed'], default: 'medium' },
      questionTypes: [{ type: String, enum: QUESTION_TYPES }],
      language: { type: String, default: 'en' },
      timeLimitMinutes: { type: Number, min: 1, max: 600, default: null },
      negativeMarking: { type: Number, min: 0, default: 0 },
      includeExplanations: { type: Boolean, default: true },
    },
    questions: [{ type: Schema.Types.ObjectId, ref: 'Question' }],
    status: { type: String, enum: ['generating', 'ready', 'failed'], default: 'generating' },
    generation: {
      jobId: { type: String, default: null },
      provider: { type: String, default: null },
      model: { type: String, default: null },
      error: { type: String, maxlength: 1000, default: null },
      rejectedCount: { type: Number, default: 0 },
    },
  },
  { timestamps: true },
);
quizSchema.index({ owner: 1, createdAt: -1 });
quizSchema.index({ owner: 1, status: 1 });
quizSchema.plugin(softDeletePlugin);

const attemptAnswerSchema = new Schema(
  {
    question: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    selectedOptionKeys: [{ type: String, match: /^[A-H]$/ }],
    // The fields below are computed by the server at submission; never accepted from clients.
    isCorrect: { type: Boolean, default: null },
    marksAwarded: { type: Number, default: 0 },
    timeSpentSeconds: { type: Number, min: 0, default: 0 },
  },
  { _id: false },
);

const quizAttemptSchema = new Schema(
  {
    quiz: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    status: { type: String, enum: ['in_progress', 'submitted', 'expired'], default: 'in_progress' },
    startedAt: { type: Date, required: true, default: () => new Date() },
    expiresAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    answers: [attemptAnswerSchema],
    result: {
      score: { type: Number, default: null },
      maxScore: { type: Number, default: null },
      correct: { type: Number, default: 0 },
      incorrect: { type: Number, default: 0 },
      unattempted: { type: Number, default: 0 },
      accuracy: { type: Number, default: null },
      timeSpentSeconds: { type: Number, default: 0 },
    },
  },
  { timestamps: true },
);
quizAttemptSchema.index({ user: 1, createdAt: -1 });
quizAttemptSchema.index({ quiz: 1, user: 1 });
quizAttemptSchema.index({ status: 1, expiresAt: 1 });

export type Quiz = InferSchemaType<typeof quizSchema>;
export type QuizAttempt = InferSchemaType<typeof quizAttemptSchema>;
export const QuizModel = model('Quiz', quizSchema);
export const QuizAttemptModel = model('QuizAttempt', quizAttemptSchema);
