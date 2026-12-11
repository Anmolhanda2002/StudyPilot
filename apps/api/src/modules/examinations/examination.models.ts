import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

const slug = {
  type: String,
  required: true,
  lowercase: true,
  trim: true,
  match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  maxlength: 100,
};

/**
 * Exam categories (e.g. "Banking", "Government – Punjab", "Technical Interviews").
 * `organization: null` means a platform-wide category managed by super admins.
 */
const examCategorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug,
    description: { type: String, trim: true, maxlength: 1000 },
    icon: { type: String, trim: true, maxlength: 64 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
examCategorySchema.index({ organization: 1, slug: 1 }, { unique: true });
examCategorySchema.index({ isActive: 1, order: 1 });
examCategorySchema.plugin(softDeletePlugin);

/** A concrete examination such as "SSC CGL 2027" or "GATE CSE". */
const examinationSchema = new Schema(
  {
    category: { type: Schema.Types.ObjectId, ref: 'ExamCategory', required: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    slug,
    shortName: { type: String, trim: true, maxlength: 30 },
    description: { type: String, trim: true, maxlength: 5000 },
    conductingBody: { type: String, trim: true, maxlength: 150 },
    officialUrl: { type: String, trim: true, maxlength: 2048 },
    upcomingDates: [
      {
        _id: false,
        label: { type: String, required: true, maxlength: 100 },
        date: { type: Date, required: true },
      },
    ],
    pattern: {
      durationMinutes: { type: Number, min: 1, max: 1440 },
      totalMarks: { type: Number, min: 0 },
      totalQuestions: { type: Number, min: 0 },
      negativeMarking: { type: Number, min: 0, default: 0 },
      stages: [{ type: String, maxlength: 100 }],
    },
    languages: [{ type: String, maxlength: 10 }],
    isActive: { type: Boolean, default: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
examinationSchema.index({ organization: 1, slug: 1 }, { unique: true });
examinationSchema.index({ category: 1, isActive: 1 });
examinationSchema.index({ name: 'text', shortName: 'text', description: 'text' });
examinationSchema.plugin(softDeletePlugin);

export type ExamCategory = InferSchemaType<typeof examCategorySchema>;
export type Examination = InferSchemaType<typeof examinationSchema>;
export const ExamCategoryModel = model('ExamCategory', examCategorySchema);
export const ExaminationModel = model('Examination', examinationSchema);
