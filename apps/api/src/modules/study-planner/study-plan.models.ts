import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

const studyPlanSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    examination: { type: Schema.Types.ObjectId, ref: 'Examination', default: null },
    examDate: { type: Date, required: true },
    startDate: { type: Date, required: true },
    dailyHours: { type: Number, required: true, min: 0.5, max: 16 },
    // 0 = Sunday … 6 = Saturday
    preferredDays: [{ type: Number, min: 0, max: 6 }],
    preparationLevel: { type: String, enum: ['beginner', 'intermediate', 'advanced'], required: true },
    subjects: [
      {
        _id: false,
        subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
        name: { type: String, required: true, maxlength: 150 },
        priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
      },
    ],
    weakTopics: [{ type: String, trim: true, maxlength: 150 }],
    status: { type: String, enum: ['draft', 'active', 'completed', 'archived'], default: 'active' },
    generatedBy: { type: String, enum: ['ai', 'manual'], default: 'manual' },
    ai: {
      provider: { type: String, default: null },
      model: { type: String, default: null },
      rationale: { type: String, maxlength: 5000, default: null },
    },
  },
  { timestamps: true },
);
studyPlanSchema.index({ user: 1, status: 1, createdAt: -1 });
studyPlanSchema.plugin(softDeletePlugin);

const studySessionSchema = new Schema(
  {
    plan: { type: Schema.Types.ObjectId, ref: 'StudyPlan', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, required: true },
    startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: null },
    durationMinutes: { type: Number, required: true, min: 5, max: 600 },
    type: { type: String, enum: ['study', 'revision', 'practice_test', 'break'], required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
    chapter: { type: Schema.Types.ObjectId, ref: 'Chapter', default: null },
    topic: { type: String, trim: true, maxlength: 150 },
    notes: { type: String, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ['planned', 'completed', 'skipped', 'rescheduled'],
      default: 'planned',
    },
    completedAt: { type: Date, default: null },
    actualMinutes: { type: Number, min: 0, default: null },
    rescheduledFrom: { type: Schema.Types.ObjectId, ref: 'StudySession', default: null },
  },
  { timestamps: true },
);
studySessionSchema.index({ user: 1, date: 1 });
studySessionSchema.index({ plan: 1, date: 1 });
studySessionSchema.index({ user: 1, status: 1, date: 1 });

export type StudyPlan = InferSchemaType<typeof studyPlanSchema>;
export type StudySession = InferSchemaType<typeof studySessionSchema>;
export const StudyPlanModel = model('StudyPlan', studyPlanSchema);
export const StudySessionModel = model('StudySession', studySessionSchema);
