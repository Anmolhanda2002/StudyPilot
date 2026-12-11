import { Schema, model, type InferSchemaType } from 'mongoose';

/** One row per (student, course): chapter completion, bookmarks and time spent. */
const userProgressSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    completedChapters: [{ type: Schema.Types.ObjectId, ref: 'Chapter' }],
    completedMaterials: [{ type: Schema.Types.ObjectId, ref: 'StudyMaterial' }],
    bookmarkedMaterials: [{ type: Schema.Types.ObjectId, ref: 'StudyMaterial' }],
    progressPercent: { type: Number, min: 0, max: 100, default: 0 },
    studyMinutes: { type: Number, min: 0, default: 0 },
    lastChapter: { type: Schema.Types.ObjectId, ref: 'Chapter', default: null },
    lastAccessedAt: { type: Date, default: null },
    // Rolling per-topic mastery computed from attempts (0–1), used for weak-topic analysis.
    topicMastery: [
      {
        _id: false,
        topic: { type: String, required: true, maxlength: 150 },
        subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
        attempted: { type: Number, default: 0 },
        correct: { type: Number, default: 0 },
        mastery: { type: Number, min: 0, max: 1, default: 0 },
        updatedAt: { type: Date, default: () => new Date() },
      },
    ],
  },
  { timestamps: true },
);
userProgressSchema.index({ user: 1, course: 1 }, { unique: true });
userProgressSchema.index({ user: 1, lastAccessedAt: -1 });
userProgressSchema.index({ organization: 1, course: 1 });

export type UserProgress = InferSchemaType<typeof userProgressSchema>;
export const UserProgressModel = model('UserProgress', userProgressSchema);
