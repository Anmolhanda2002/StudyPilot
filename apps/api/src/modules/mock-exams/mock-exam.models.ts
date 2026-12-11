import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

const sectionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
    questions: [{ type: Schema.Types.ObjectId, ref: 'Question' }],
    marksPerQuestion: { type: Number, min: 0, default: 1 },
    negativeMarksPerQuestion: { type: Number, min: 0, default: 0 },
    sectionTimeLimitMinutes: { type: Number, min: 1, default: null },
  },
  { _id: true },
);

const mockExamSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 5000 },
    instructions: { type: String, trim: true, maxlength: 20_000 },
    examination: { type: Schema.Types.ObjectId, ref: 'Examination', default: null },
    course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
    sections: { type: [sectionSchema], default: [] },
    durationMinutes: { type: Number, required: true, min: 1, max: 600 },
    totalMarks: { type: Number, min: 0, default: 0 },
    passingMarks: { type: Number, min: 0, default: null },
    maxAttempts: { type: Number, min: 1, default: 1 },
    availableFrom: { type: Date, default: null },
    availableUntil: { type: Date, default: null },
    shuffleQuestions: { type: Boolean, default: false },
    shuffleOptions: { type: Boolean, default: false },
    showResultsImmediately: { type: Boolean, default: true },
    visibility: { type: String, enum: ['public', 'organization'], default: 'organization' },
    status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
mockExamSchema.index({ organization: 1, status: 1, createdAt: -1 });
mockExamSchema.index({ examination: 1, status: 1 });
mockExamSchema.index({ status: 1, availableFrom: 1, availableUntil: 1 });
mockExamSchema.plugin(softDeletePlugin);

const examAnswerSchema = new Schema(
  {
    question: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    section: { type: Schema.Types.ObjectId, default: null },
    selectedOptionKeys: [{ type: String, match: /^[A-H]$/ }],
    markedForReview: { type: Boolean, default: false },
    visited: { type: Boolean, default: false },
    answeredAt: { type: Date, default: null },
    timeSpentSeconds: { type: Number, min: 0, default: 0 },
    // Server-computed at evaluation time.
    isCorrect: { type: Boolean, default: null },
    marksAwarded: { type: Number, default: 0 },
  },
  { _id: false },
);

const scoreBreakdownSchema = new Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    score: { type: Number, default: 0 },
    maxScore: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    incorrect: { type: Number, default: 0 },
    unattempted: { type: Number, default: 0 },
  },
  { _id: false },
);

const examAttemptSchema = new Schema(
  {
    mockExam: { type: Schema.Types.ObjectId, ref: 'MockExam', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    attemptNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['in_progress', 'submitted', 'auto_submitted'],
      default: 'in_progress',
    },
    startedAt: { type: Date, required: true, default: () => new Date() },
    // Server-side deadline. Answers saved after it are rejected; a sweeper auto-submits.
    expiresAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    questionOrder: [{ type: Schema.Types.ObjectId, ref: 'Question' }],
    answers: [examAnswerSchema],
    result: {
      score: { type: Number, default: null },
      maxScore: { type: Number, default: null },
      correct: { type: Number, default: 0 },
      incorrect: { type: Number, default: 0 },
      unattempted: { type: Number, default: 0 },
      accuracy: { type: Number, default: null },
      timeSpentSeconds: { type: Number, default: 0 },
      passed: { type: Boolean, default: null },
      sectionScores: [scoreBreakdownSchema],
      topicScores: [scoreBreakdownSchema],
      aiSuggestions: { type: String, maxlength: 10_000, default: null },
    },
  },
  { timestamps: true },
);
examAttemptSchema.index({ mockExam: 1, user: 1, attemptNumber: 1 }, { unique: true });
examAttemptSchema.index({ user: 1, createdAt: -1 });
examAttemptSchema.index({ status: 1, expiresAt: 1 });
examAttemptSchema.index({ organization: 1, mockExam: 1, status: 1 });

export type MockExam = InferSchemaType<typeof mockExamSchema>;
export type ExamAttempt = InferSchemaType<typeof examAttemptSchema>;
export const MockExamModel = model('MockExam', mockExamSchema);
export const ExamAttemptModel = model('ExamAttempt', examAttemptSchema);
