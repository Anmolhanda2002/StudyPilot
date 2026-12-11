import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

export const QUESTION_TYPES = ['mcq_single', 'mcq_multiple', 'true_false'] as const;
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export const QUESTION_STATUSES = [
  'draft',
  'pending_review',
  'approved',
  'rejected',
  'archived',
] as const;

const questionBankSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000 },
    examination: { type: Schema.Types.ObjectId, ref: 'Examination', default: null },
    course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
    visibility: { type: String, enum: ['private', 'organization', 'public'], default: 'organization' },
    // Denormalised counter, maintained by the question service.
    questionCount: { type: Number, default: 0, min: 0 },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
questionBankSchema.index({ organization: 1, createdAt: -1 });
questionBankSchema.index({ examination: 1, subject: 1 });
questionBankSchema.plugin(softDeletePlugin);

const optionSchema = new Schema(
  {
    key: { type: String, required: true, match: /^[A-H]$/ },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const questionSchema = new Schema(
  {
    bank: { type: Schema.Types.ObjectId, ref: 'QuestionBank', default: null },
    type: { type: String, enum: QUESTION_TYPES, required: true },
    stem: { type: String, required: true, trim: true, maxlength: 5000 },
    options: { type: [optionSchema], required: true },
    // Never sent to students before an attempt is submitted (enforced by attempt serializers).
    correctOptionKeys: { type: [String], required: true },
    explanation: { type: String, trim: true, maxlength: 10_000 },
    difficulty: { type: String, enum: DIFFICULTIES, default: 'medium' },
    examinations: [{ type: Schema.Types.ObjectId, ref: 'Examination' }],
    course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
    chapter: { type: Schema.Types.ObjectId, ref: 'Chapter', default: null },
    topic: { type: String, trim: true, maxlength: 150 },
    tags: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
    language: { type: String, default: 'en', maxlength: 10 },
    marks: { type: Number, default: 1, min: 0 },
    negativeMarks: { type: Number, default: 0, min: 0 },
    source: { type: String, enum: ['manual', 'ai', 'pyq', 'import'], default: 'manual' },
    pyq: {
      examName: { type: String, maxlength: 150 },
      year: { type: Number, min: 1950, max: 2100 },
    },
    ai: {
      provider: { type: String, default: null },
      model: { type: String, default: null },
      sourceDocument: { type: Schema.Types.ObjectId, ref: 'Document', default: null },
      validationNotes: { type: String, maxlength: 2000, default: null },
    },
    status: { type: String, enum: QUESTION_STATUSES, default: 'draft' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    // Personal AI quiz questions belong to a student; bank questions belong to the org.
    owner: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// Structural integrity of a question, regardless of who (or which model) wrote it.
questionSchema.pre('validate', function validateAnswerKeys() {
  const keys = this.options.map((o) => o.key);
  if (new Set(keys).size !== keys.length) {
    this.invalidate('options', 'Option keys must be unique');
  }
  const correct = this.correctOptionKeys;
  if (correct.length === 0 || correct.some((k) => !keys.includes(k))) {
    this.invalidate('correctOptionKeys', 'Correct answers must reference existing options');
  }
  if (this.type === 'true_false' && this.options.length !== 2) {
    this.invalidate('options', 'True/False questions must have exactly 2 options');
  } else if (this.type !== 'true_false' && (this.options.length < 2 || this.options.length > 8)) {
    this.invalidate('options', 'Multiple-choice questions must have 2–8 options');
  }
  if ((this.type === 'mcq_single' || this.type === 'true_false') && correct.length !== 1) {
    this.invalidate('correctOptionKeys', 'This question type must have exactly one correct answer');
  }
});

questionSchema.index({ organization: 1, status: 1, createdAt: -1 });
questionSchema.index({ bank: 1, status: 1 });
questionSchema.index({ subject: 1, chapter: 1, difficulty: 1, status: 1 });
questionSchema.index({ examinations: 1, source: 1, 'pyq.year': -1 });
questionSchema.index({ owner: 1, createdAt: -1 });
questionSchema.index({ stem: 'text', topic: 'text', tags: 'text' });
questionSchema.plugin(softDeletePlugin);

export type QuestionBank = InferSchemaType<typeof questionBankSchema>;
export type Question = InferSchemaType<typeof questionSchema>;
export const QuestionBankModel = model('QuestionBank', questionBankSchema);
export const QuestionModel = model('Question', questionSchema);
