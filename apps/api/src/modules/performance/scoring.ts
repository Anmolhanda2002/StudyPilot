import { Schema, model, type Types } from 'mongoose';
import { logger } from '../../core/logger.js';

export interface GradableQuestion {
  _id: Types.ObjectId;
  type: string;
  correctOptionKeys: string[];
  topic?: string | null;
  subject?: Types.ObjectId | null;
  difficulty?: string | null;
}

export interface Grade {
  status: 'correct' | 'incorrect' | 'unattempted';
  isCorrect: boolean | null;
  marks: number;
}

/**
 * Server-side grading. Multi-select questions are all-or-nothing (exact set match); a wrong
 * attempt costs `negative` marks; leaving a question blank costs nothing.
 */
export function gradeAnswer(q: GradableQuestion, selected: string[] | undefined, marks: number, negative: number): Grade {
  const picked = [...new Set(selected ?? [])].sort();
  if (picked.length === 0) return { status: 'unattempted', isCorrect: null, marks: 0 };
  const correct = [...q.correctOptionKeys].sort();
  const ok = picked.length === correct.length && picked.every((k, i) => k === correct[i]);
  return ok ? { status: 'correct', isCorrect: true, marks } : { status: 'incorrect', isCorrect: false, marks: -negative };
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Per-user rolling statistics by topic: the basis of weak-topic analysis and recommendations. */
const topicStatSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    topic: { type: String, required: true, maxlength: 150 },
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
    attempted: { type: Number, default: 0, min: 0 },
    correct: { type: Number, default: 0, min: 0 },
    // Exponentially weighted accuracy (recent answers matter more), 0–1.
    mastery: { type: Number, default: 0, min: 0, max: 1 },
    lastAttemptAt: { type: Date, default: null },
  },
  { timestamps: true },
);
topicStatSchema.index({ user: 1, topic: 1 }, { unique: true });
topicStatSchema.index({ user: 1, mastery: 1 });
topicStatSchema.index({ organization: 1, topic: 1 });
export const TopicStatModel = model('TopicStat', topicStatSchema);

const ALPHA = 0.3;

/** Folds a batch of graded answers into the user's topic statistics. Never throws. */
export async function recordTopicResults(
  userId: Types.ObjectId,
  organizationId: Types.ObjectId,
  results: { topic?: string | null; subject?: Types.ObjectId | null; correct: boolean }[],
): Promise<void> {
  const byTopic = new Map<string, { subject: Types.ObjectId | null; outcomes: boolean[] }>();
  for (const r of results) {
    const topic = r.topic?.trim();
    if (!topic) continue;
    const entry = byTopic.get(topic) ?? { subject: r.subject ?? null, outcomes: [] };
    entry.outcomes.push(r.correct);
    byTopic.set(topic, entry);
  }
  try {
    for (const [topic, { subject, outcomes }] of byTopic) {
      const existing = await TopicStatModel.findOne({ user: userId, topic });
      let mastery = existing?.mastery ?? (outcomes[0] ? 0.5 : 0.3);
      for (const ok of outcomes) mastery = (1 - ALPHA) * mastery + ALPHA * (ok ? 1 : 0);
      await TopicStatModel.updateOne(
        { user: userId, topic },
        {
          $inc: { attempted: outcomes.length, correct: outcomes.filter(Boolean).length },
          $set: { mastery: round2(mastery), lastAttemptAt: new Date(), ...(subject ? { subject } : {}) },
          $setOnInsert: { organization: organizationId },
        },
        { upsert: true },
      );
    }
  } catch (err) {
    logger.error({ err }, 'Failed to record topic results');
  }
}
