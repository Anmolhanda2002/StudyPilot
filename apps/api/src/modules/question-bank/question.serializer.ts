import type { Types } from 'mongoose';

interface QuestionLike {
  _id: Types.ObjectId;
  type: string;
  stem: string;
  options: { key: string; text: string }[];
  correctOptionKeys?: string[];
  explanation?: string | null;
  difficulty?: string | null;
  topic?: string | null;
  marks?: number | null;
  negativeMarks?: number | null;
  language?: string | null;
}

/** Deterministic shuffle seeded by a string (stable per attempt, different across attempts). */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    const j = ((h ^= h >>> 16) >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** What a student may see while attempting: never the answer key or the explanation. */
export function toAttemptQuestion(q: QuestionLike, shuffleSeed?: string) {
  return {
    _id: q._id,
    type: q.type,
    stem: q.stem,
    options: shuffleSeed ? seededShuffle(q.options, `${shuffleSeed}:${String(q._id)}`) : q.options,
    difficulty: q.difficulty ?? null,
    topic: q.topic ?? null,
    marks: q.marks ?? 1,
    negativeMarks: q.negativeMarks ?? 0,
    multipleCorrect: q.type === 'mcq_multiple',
  };
}

/** Full question with answer key and explanation, for after submission. */
export function toReviewQuestion(q: QuestionLike) {
  return {
    ...toAttemptQuestion(q),
    correctOptionKeys: q.correctOptionKeys ?? [],
    explanation: q.explanation ?? null,
  };
}
