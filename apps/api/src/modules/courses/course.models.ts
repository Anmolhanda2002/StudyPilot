import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

const slug = {
  type: String,
  required: true,
  lowercase: true,
  trim: true,
  match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  maxlength: 120,
};
const publishStatus = {
  type: String,
  enum: ['draft', 'published', 'archived'],
  default: 'draft',
};

const courseSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug,
    description: { type: String, trim: true, maxlength: 10_000 },
    examinations: [{ type: Schema.Types.ObjectId, ref: 'Examination' }],
    instructors: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    level: { type: String, enum: ['beginner', 'intermediate', 'advanced'], default: 'beginner' },
    language: { type: String, default: 'en', maxlength: 10 },
    tags: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
    thumbnailUrl: { type: String, trim: true, maxlength: 2048 },
    // public: visible to every student on the platform; organization: only to members.
    visibility: { type: String, enum: ['public', 'organization'], default: 'organization' },
    status: publishStatus,
    publishedAt: { type: Date, default: null },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
courseSchema.index({ organization: 1, slug: 1 }, { unique: true });
courseSchema.index({ status: 1, visibility: 1, createdAt: -1 });
courseSchema.index({ examinations: 1, status: 1 });
courseSchema.index({ instructors: 1 });
courseSchema.index({ title: 'text', description: 'text', tags: 'text' });
courseSchema.plugin(softDeletePlugin);

const subjectSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    slug,
    description: { type: String, trim: true, maxlength: 5000 },
    order: { type: Number, default: 0 },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
subjectSchema.index({ course: 1, slug: 1 }, { unique: true });
subjectSchema.index({ course: 1, order: 1 });
subjectSchema.plugin(softDeletePlugin);

const chapterSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug,
    description: { type: String, trim: true, maxlength: 5000 },
    topics: [{ type: String, trim: true, maxlength: 150 }],
    order: { type: Number, default: 0 },
    estimatedMinutes: { type: Number, min: 0, default: 30 },
    status: publishStatus,
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
chapterSchema.index({ subject: 1, slug: 1 }, { unique: true });
chapterSchema.index({ subject: 1, order: 1 });
chapterSchema.index({ course: 1, status: 1 });
chapterSchema.plugin(softDeletePlugin);

const studyMaterialSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    chapter: { type: Schema.Types.ObjectId, ref: 'Chapter', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    type: { type: String, enum: ['note', 'document', 'video', 'link'], required: true },
    // Markdown body for `note`; capped so large content goes through Document storage instead.
    content: { type: String, maxlength: 200_000 },
    document: { type: Schema.Types.ObjectId, ref: 'Document', default: null },
    url: { type: String, trim: true, maxlength: 2048 },
    isDownloadable: { type: Boolean, default: false },
    aiSummary: { type: String, maxlength: 20_000 },
    order: { type: Number, default: 0 },
    status: publishStatus,
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
studyMaterialSchema.index({ chapter: 1, order: 1 });
studyMaterialSchema.index({ course: 1, status: 1 });
studyMaterialSchema.index({ title: 'text', content: 'text' });
studyMaterialSchema.plugin(softDeletePlugin);

export type Course = InferSchemaType<typeof courseSchema>;
export type Subject = InferSchemaType<typeof subjectSchema>;
export type Chapter = InferSchemaType<typeof chapterSchema>;
export type StudyMaterial = InferSchemaType<typeof studyMaterialSchema>;
export const CourseModel = model('Course', courseSchema);
export const SubjectModel = model('Subject', subjectSchema);
export const ChapterModel = model('Chapter', chapterSchema);
export const StudyMaterialModel = model('StudyMaterial', studyMaterialSchema);
