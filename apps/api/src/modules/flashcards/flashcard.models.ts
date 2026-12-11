import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

const flashcardSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    deck: { type: String, trim: true, maxlength: 100, default: 'General' },
    front: { type: String, required: true, trim: true, maxlength: 2000 },
    back: { type: String, required: true, trim: true, maxlength: 5000 },
    explanation: { type: String, trim: true, maxlength: 5000 },
    source: {
      type: { type: String, enum: ['manual', 'document', 'chapter', 'conversation'], default: 'manual' },
      document: { type: Schema.Types.ObjectId, ref: 'Document', default: null },
      chapter: { type: Schema.Types.ObjectId, ref: 'Chapter', default: null },
      conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', default: null },
    },
    tags: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
    isBookmarked: { type: Boolean, default: false },
    // SM-2 style spaced-repetition state.
    srs: {
      easeFactor: { type: Number, default: 2.5, min: 1.3 },
      intervalDays: { type: Number, default: 0, min: 0 },
      repetitions: { type: Number, default: 0, min: 0 },
      dueAt: { type: Date, default: () => new Date() },
      lastReviewedAt: { type: Date, default: null },
      lastRating: { type: String, enum: ['easy', 'medium', 'difficult', null], default: null },
    },
  },
  { timestamps: true },
);
flashcardSchema.index({ owner: 1, 'srs.dueAt': 1 });
flashcardSchema.index({ owner: 1, deck: 1, createdAt: -1 });
flashcardSchema.index({ owner: 1, isBookmarked: 1 });
flashcardSchema.plugin(softDeletePlugin);

const flashcardReviewSchema = new Schema(
  {
    flashcard: { type: Schema.Types.ObjectId, ref: 'Flashcard', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    rating: { type: String, enum: ['easy', 'medium', 'difficult'], required: true },
    previousIntervalDays: { type: Number, min: 0, required: true },
    nextIntervalDays: { type: Number, min: 0, required: true },
    nextDueAt: { type: Date, required: true },
    responseTimeMs: { type: Number, min: 0, default: null },
  },
  { timestamps: { createdAt: 'reviewedAt', updatedAt: false } },
);
flashcardReviewSchema.index({ user: 1, reviewedAt: -1 });
flashcardReviewSchema.index({ flashcard: 1, reviewedAt: -1 });

export type Flashcard = InferSchemaType<typeof flashcardSchema>;
export type FlashcardReview = InferSchemaType<typeof flashcardReviewSchema>;
export const FlashcardModel = model('Flashcard', flashcardSchema);
export const FlashcardReviewModel = model('FlashcardReview', flashcardReviewSchema);
