import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { objectIdSchema } from '../../core/validators.js';
import { DIFFICULTIES, QUESTION_TYPES } from '../question-bank/question.models.js';

export const generateQuizSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    source: z.object({
      type: z.enum(['document', 'subject', 'chapter', 'topic', 'pyq', 'text', 'question_bank']),
      document: objectIdSchema.optional(),
      subject: objectIdSchema.optional(),
      chapter: objectIdSchema.optional(),
      topic: z.string().trim().min(2).max(150).optional(),
      text: z.string().trim().min(100).max(30_000).optional(),
      bank: objectIdSchema.optional(),
      examination: objectIdSchema.optional(),
    }),
    numQuestions: z.number().int().min(1).max(50).default(10),
    difficulty: z.enum([...DIFFICULTIES, 'mixed']).default('medium'),
    questionTypes: z.array(z.enum(QUESTION_TYPES)).min(1).default(['mcq_single']),
    language: z.enum(['en', 'hi', 'pa']).default('en'),
    timeLimitMinutes: z.number().int().min(1).max(600).nullable().optional(),
    negativeMarking: z.number().min(0).max(5).default(0),
    includeExplanations: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    const required: Record<string, keyof typeof v.source> = {
      document: 'document',
      subject: 'subject',
      chapter: 'chapter',
      topic: 'topic',
      text: 'text',
      question_bank: 'bank',
    };
    const field = required[v.source.type];
    if (field && !v.source[field]) {
      ctx.addIssue({ code: 'custom', path: ['source', field], message: `source.${field} is required for ${v.source.type} quizzes` });
    }
  });

export const listQuizzesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['generating', 'ready', 'failed']).optional(),
});

export const answerSchema = z.object({
  question: objectIdSchema,
  selectedOptionKeys: z.array(z.string().regex(/^[A-H]$/)).max(8),
  timeSpentSeconds: z.number().int().min(0).max(36_000).optional(),
});

export const saveAnswersSchema = z.object({ answers: z.array(answerSchema).max(200) });
export const submitAttemptSchema = z.object({ answers: z.array(answerSchema).max(200).optional() });

export type GenerateQuizInput = z.infer<typeof generateQuizSchema>;
export type ListQuizzesQuery = z.infer<typeof listQuizzesQuerySchema>;
export type AnswerInput = z.infer<typeof answerSchema>;
