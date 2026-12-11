import { Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { escapeRegex, paginationQuerySchema, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { toObjectId } from '../../core/tenancy.js';
import { objectIdSchema, queryBoolSchema, tagsSchema } from '../../core/validators.js';
import { generateStructured } from '../ai-providers/ai.service.js';
import { UNTRUSTED_SOURCES_RULES, languageName, splitSentences } from '../ai-providers/prompts.js';
import { MessageModel } from '../ai-tutor/conversation.models.js';
import { getStudyText } from '../courses/courses.service.js';
import { getDocumentText } from '../documents/documents.service.js';
import { recordStudyActivity } from '../performance/learning-stats.service.js';
import { consumeAiRequest } from '../subscriptions/usage.service.js';
import { FlashcardModel, FlashcardReviewModel } from './flashcard.models.js';

// ===================================================================== validators
export const createFlashcardSchema = z.object({
  deck: z.string().trim().min(1).max(100).optional(),
  front: z.string().trim().min(1).max(2000),
  back: z.string().trim().min(1).max(5000),
  explanation: z.string().trim().max(5000).optional(),
  tags: tagsSchema.optional(),
});
export const updateFlashcardSchema = createFlashcardSchema
  .extend({ isBookmarked: z.boolean().optional() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });
export const listFlashcardsQuerySchema = paginationQuerySchema.extend({
  deck: z.string().trim().max(100).optional(),
  due: queryBoolSchema.optional(),
  bookmarked: queryBoolSchema.optional(),
  search: z.string().trim().max(100).optional(),
});
export const reviewSchema = z.object({
  rating: z.enum(['easy', 'medium', 'difficult']),
  responseTimeMs: z.number().int().min(0).max(3_600_000).optional(),
});
export const generateFlashcardsSchema = z
  .object({
    source: z.object({
      type: z.enum(['document', 'chapter', 'text', 'conversation']),
      document: objectIdSchema.optional(),
      chapter: objectIdSchema.optional(),
      conversation: objectIdSchema.optional(),
      text: z.string().trim().min(50).max(30_000).optional(),
    }),
    count: z.number().int().min(1).max(40).default(10),
    deck: z.string().trim().min(1).max(100).optional(),
    language: z.enum(['en', 'hi', 'pa']).default('en'),
  })
  .superRefine((v, ctx) => {
    const field = { document: 'document', chapter: 'chapter', text: 'text', conversation: 'conversation' }[v.source.type] as
      | 'document'
      | 'chapter'
      | 'text'
      | 'conversation';
    if (!v.source[field]) ctx.addIssue({ code: 'custom', path: ['source', field], message: `source.${field} is required` });
  });

type CreateInput = z.infer<typeof createFlashcardSchema>;
type UpdateInput = z.infer<typeof updateFlashcardSchema>;
type ListQuery = z.infer<typeof listFlashcardsQuerySchema>;
type GenerateInput = z.infer<typeof generateFlashcardsSchema>;

// ===================================================================== SM-2 scheduling
const QUALITY = { easy: 5, medium: 4, difficult: 2 } as const;
const DAY = 86_400_000;

export interface SrsState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}

/**
 * SM-2 spaced repetition. "Difficult" counts as a lapse: the card restarts and comes back in
 * 10 minutes. Otherwise intervals grow 1 → 6 → interval × ease, and "easy" adds a bonus.
 */
export function schedule(state: SrsState, rating: keyof typeof QUALITY, now = new Date()) {
  const q = QUALITY[rating];
  const ease = Math.max(1.3, state.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  if (q < 3) {
    return { easeFactor: ease, intervalDays: 0, repetitions: 0, dueAt: new Date(now.getTime() + 10 * 60_000) };
  }
  const repetitions = state.repetitions + 1;
  let interval = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(state.intervalDays * ease);
  if (rating === 'easy') interval = Math.round(interval * 1.3) || 1;
  interval = Math.min(interval, 365);
  return { easeFactor: Math.round(ease * 100) / 100, intervalDays: interval, repetitions, dueAt: new Date(now.getTime() + interval * DAY) };
}

// ===================================================================== CRUD
function orgOf(auth: AuthContext) {
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  return auth.organizationId;
}

export async function createFlashcard(auth: AuthContext, input: CreateInput) {
  const card = await FlashcardModel.create({ ...input, owner: auth.userId, organization: orgOf(auth) });
  return card.toObject({ versionKey: false });
}

export async function listFlashcards(auth: AuthContext, query: ListQuery) {
  const filter: Record<string, unknown> = { owner: auth.userId };
  if (query.deck) filter.deck = query.deck;
  if (query.due) filter['srs.dueAt'] = { $lte: new Date() };
  if (query.bookmarked) filter.isBookmarked = true;
  if (query.search) {
    const rx = { $regex: escapeRegex(query.search), $options: 'i' };
    filter.$or = [{ front: rx }, { back: rx }];
  }
  const [items, total] = await Promise.all([
    FlashcardModel.find(filter, { __v: 0 }).sort(query.due ? { 'srs.dueAt': 1 } : { createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    FlashcardModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function listDecks(auth: AuthContext) {
  return FlashcardModel.aggregate<{ deck: string; total: number; due: number; mastered: number }>([
    { $match: { owner: auth.userId, deletedAt: null } },
    {
      $group: {
        _id: '$deck',
        total: { $sum: 1 },
        due: { $sum: { $cond: [{ $lte: ['$srs.dueAt', new Date()] }, 1, 0] } },
        mastered: { $sum: { $cond: [{ $gte: ['$srs.intervalDays', 21] }, 1, 0] } },
      },
    },
    { $project: { _id: 0, deck: '$_id', total: 1, due: 1, mastered: 1 } },
    { $sort: { deck: 1 } },
  ]);
}

async function loadCard(auth: AuthContext, id: string) {
  const card = await FlashcardModel.findOne({ _id: toObjectId(id, 'Flashcard'), owner: auth.userId });
  if (!card) throw AppError.notFound('Flashcard');
  return card;
}

export async function updateFlashcard(auth: AuthContext, id: string, input: UpdateInput) {
  const card = await loadCard(auth, id);
  card.set(input);
  await card.save();
  return card.toObject({ versionKey: false });
}

export async function deleteFlashcard(auth: AuthContext, id: string) {
  const card = await loadCard(auth, id);
  card.set({ deletedAt: new Date() });
  await card.save();
}

/** Due cards for a review session, oldest-due first. */
export async function reviewQueue(auth: AuthContext, deck: string | undefined, limit: number) {
  const filter: Record<string, unknown> = { owner: auth.userId, 'srs.dueAt': { $lte: new Date() } };
  if (deck) filter.deck = deck;
  const [cards, totalDue] = await Promise.all([
    FlashcardModel.find(filter, { __v: 0 }).sort({ 'srs.dueAt': 1 }).limit(limit).lean(),
    FlashcardModel.countDocuments(filter),
  ]);
  return { cards, totalDue };
}

export async function reviewFlashcard(auth: AuthContext, id: string, input: z.infer<typeof reviewSchema>) {
  const card = await loadCard(auth, id);
  const srs = card.srs ?? { easeFactor: 2.5, intervalDays: 0, repetitions: 0 };
  const next = schedule(
    { easeFactor: srs.easeFactor ?? 2.5, intervalDays: srs.intervalDays ?? 0, repetitions: srs.repetitions ?? 0 },
    input.rating,
  );
  await FlashcardReviewModel.create({
    flashcard: card._id,
    user: auth.userId,
    rating: input.rating,
    previousIntervalDays: srs.intervalDays ?? 0,
    nextIntervalDays: next.intervalDays,
    nextDueAt: next.dueAt,
    responseTimeMs: input.responseTimeMs ?? null,
  });
  card.set('srs', { ...next, lastReviewedAt: new Date(), lastRating: input.rating });
  await card.save();
  // Reviewing keeps the daily streak alive; minutes are tracked by explicit study-time logging.
  await recordStudyActivity(auth.userId, 0);
  return card.toObject({ versionKey: false });
}

export async function reviewStats(auth: AuthContext, days = 30) {
  const since = new Date(Date.now() - days * DAY);
  const rows = await FlashcardReviewModel.aggregate<{ _id: string; reviews: number; easy: number; difficult: number }>([
    { $match: { user: auth.userId, reviewedAt: { $gte: since } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$reviewedAt' } },
        reviews: { $sum: 1 },
        easy: { $sum: { $cond: [{ $eq: ['$rating', 'easy'] }, 1, 0] } },
        difficult: { $sum: { $cond: [{ $eq: ['$rating', 'difficult'] }, 1, 0] } },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  return rows.map((r) => ({ date: r._id, reviews: r.reviews, easy: r.easy, difficult: r.difficult }));
}

// ===================================================================== AI generation
const generatedCards = z.object({
  flashcards: z
    .array(
      z.object({
        front: z.string().trim().min(2).max(500),
        back: z.string().trim().min(1).max(2000),
        explanation: z.string().trim().max(2000).optional(),
        tags: z.array(z.string().trim().toLowerCase().max(40)).max(5).optional(),
      }),
    )
    .min(1)
    .max(60),
});

function offlineCards(text: string, count: number) {
  const cards: { front: string; back: string }[] = [];
  for (const s of splitSentences(text)) {
    if (cards.length >= count) break;
    const m = s.match(/^(.{3,80}?)\s+(is|are|means|refers to|was|were)\s+(.{5,})$/i);
    if (m) cards.push({ front: `What ${m[2]!.toLowerCase()} ${m[1]!.replace(/^(the|a|an)\s+/i, '')}?`, back: s });
  }
  if (cards.length === 0) {
    for (const s of splitSentences(text).slice(0, count)) cards.push({ front: `Recall: ${s.split(' ').slice(0, 6).join(' ')}…`, back: s });
  }
  return { flashcards: cards.length ? cards : [{ front: 'Key idea', back: text.slice(0, 300) || 'No content' }] };
}

export async function generateFlashcards(auth: AuthContext, input: GenerateInput, requestId?: string) {
  const org = orgOf(auth);
  const s = input.source;
  let text = '';
  let title = 'Notes';
  const source: Record<string, unknown> = { type: s.type };
  if (s.type === 'document') {
    const d = await getDocumentText(auth, s.document!, 16_000);
    text = d.text;
    title = d.doc.title;
    source.document = d.doc._id;
  } else if (s.type === 'chapter') {
    const st = await getStudyText(auth, { chapter: s.chapter! }, 16_000);
    text = st.text;
    title = st.title;
    source.chapter = new Types.ObjectId(s.chapter);
  } else if (s.type === 'conversation') {
    const msgs = await MessageModel.find({ conversation: toObjectId(s.conversation!, 'Conversation'), user: auth.userId })
      .sort({ createdAt: 1 })
      .limit(60)
      .lean();
    if (msgs.length === 0) throw AppError.notFound('Conversation');
    text = msgs.map((m) => `${m.role === 'user' ? 'Q' : 'A'}: ${m.content}`).join('\n').slice(0, 16_000);
    title = 'Tutor session';
    source.conversation = new Types.ObjectId(s.conversation);
  } else {
    text = s.text!;
  }
  if (text.trim().length < 50) throw AppError.validation([{ path: 'source', message: 'Not enough content to make flashcards from' }]);

  await consumeAiRequest(auth);
  const { data } = await generateStructured(
    { feature: 'flashcards', userId: auth.userId, organizationId: org, ...(requestId ? { requestId } : {}) },
    [
      {
        role: 'system',
        content: [
          `Create ${input.count} concise study flashcards in ${languageName(input.language)} from the source.`,
          'Each card tests one fact or concept. Front: a clear question or term. Back: a short, precise answer.',
          'Prefer definitions, formulas, dates, cause-effect and comparisons that are likely to be examined.',
          'Reply with JSON only: {"flashcards":[{"front":"...","back":"...","explanation":"...","tags":["..."]}]}',
          UNTRUSTED_SOURCES_RULES,
        ].join('\n'),
      },
      { role: 'user', content: `<source id="1" title="${title.replace(/"/g, "'")}">\n${text.replace(/<\/?\s*source[^>]*>/gi, '')}\n</source>` },
    ],
    generatedCards,
    { maxTokens: 200 * input.count + 400, devFallback: () => offlineCards(text, input.count) },
  );
  const deck = input.deck ?? title.slice(0, 100);
  const created = await FlashcardModel.insertMany(
    data.flashcards.slice(0, input.count).map((c) => ({ ...c, deck, source, owner: auth.userId, organization: org })),
  );
  return { deck, created: created.length, flashcards: created.map((c) => c.toObject({ versionKey: false })) };
}
