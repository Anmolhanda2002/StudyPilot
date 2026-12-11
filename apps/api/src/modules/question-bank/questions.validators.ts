import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { objectIdSchema, tagsSchema } from '../../core/validators.js';
import { DIFFICULTIES, QUESTION_STATUSES, QUESTION_TYPES } from './question.models.js';

const notEmpty = { message: 'Provide at least one field to update' };

export const createBankSchema = z.object({
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
  examination: objectIdSchema.nullable().optional(),
  course: objectIdSchema.nullable().optional(),
  subject: objectIdSchema.nullable().optional(),
  visibility: z.enum(['private', 'organization', 'public']).optional(),
});
export const updateBankSchema = createBankSchema.partial().refine((v) => Object.keys(v).length > 0, notEmpty);
export const listBanksQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  examination: objectIdSchema.optional(),
  subject: objectIdSchema.optional(),
});

export const optionSchema = z.object({
  key: z.string().regex(/^[A-H]$/, 'Option keys are single letters A–H'),
  text: z.string().trim().min(1).max(2000),
});

const questionFields = z.object({
  bank: objectIdSchema.nullable().optional(),
  type: z.enum(QUESTION_TYPES),
  stem: z.string().trim().min(3).max(5000),
  options: z.array(optionSchema).min(2).max(8),
  correctOptionKeys: z.array(z.string().regex(/^[A-H]$/)).min(1).max(8),
  explanation: z.string().trim().max(10_000).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  examinations: z.array(objectIdSchema).max(10).optional(),
  course: objectIdSchema.nullable().optional(),
  subject: objectIdSchema.nullable().optional(),
  chapter: objectIdSchema.nullable().optional(),
  topic: z.string().trim().max(150).optional(),
  tags: tagsSchema.optional(),
  language: z.string().trim().min(2).max(10).optional(),
  marks: z.number().min(0).max(100).optional(),
  negativeMarks: z.number().min(0).max(100).optional(),
  source: z.enum(['manual', 'pyq', 'import']).optional(),
  pyq: z
    .object({ examName: z.string().trim().max(150).optional(), year: z.number().int().min(1950).max(2100).optional() })
    .optional(),
  status: z.enum(['draft', 'pending_review', 'approved']).optional(),
});

/** Structural checks that mirror the Mongoose validator, so clients get a 422 with paths. */
function checkStructure(
  v: { type?: string; options?: { key: string }[]; correctOptionKeys?: string[] },
  ctx: z.RefinementCtx,
) {
  if (!v.options || !v.correctOptionKeys || !v.type) return;
  const keys = v.options.map((o) => o.key);
  if (new Set(keys).size !== keys.length) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: 'Option keys must be unique' });
  }
  if (v.correctOptionKeys.some((k) => !keys.includes(k))) {
    ctx.addIssue({ code: 'custom', path: ['correctOptionKeys'], message: 'Correct answers must reference existing options' });
  }
  if (v.type === 'true_false' && keys.length !== 2) {
    ctx.addIssue({ code: 'custom', path: ['options'], message: 'True/False questions must have exactly 2 options' });
  }
  if ((v.type === 'mcq_single' || v.type === 'true_false') && v.correctOptionKeys.length !== 1) {
    ctx.addIssue({ code: 'custom', path: ['correctOptionKeys'], message: 'This question type must have exactly one correct answer' });
  }
}

export const createQuestionSchema = questionFields.superRefine(checkStructure);
export const updateQuestionSchema = questionFields
  .partial()
  .refine((v) => Object.keys(v).length > 0, notEmpty)
  .superRefine(checkStructure);

export const importQuestionsSchema = z.object({
  bank: objectIdSchema,
  questions: z.array(createQuestionSchema).min(1).max(500),
});

export const reviewQuestionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  notes: z.string().trim().max(2000).optional(),
});

export const listQuestionsQuerySchema = paginationQuerySchema.extend({
  bank: objectIdSchema.optional(),
  status: z.enum(QUESTION_STATUSES).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  type: z.enum(QUESTION_TYPES).optional(),
  source: z.enum(['manual', 'ai', 'pyq', 'import']).optional(),
  examination: objectIdSchema.optional(),
  subject: objectIdSchema.optional(),
  chapter: objectIdSchema.optional(),
  topic: z.string().trim().max(150).optional(),
  search: z.string().trim().max(100).optional(),
  year: z.coerce.number().int().min(1950).max(2100).optional(),
});

export type CreateBankInput = z.infer<typeof createBankSchema>;
export type UpdateBankInput = z.infer<typeof updateBankSchema>;
export type ListBanksQuery = z.infer<typeof listBanksQuerySchema>;
export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;
export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;
export type ImportQuestionsInput = z.infer<typeof importQuestionsSchema>;
export type ReviewQuestionInput = z.infer<typeof reviewQuestionSchema>;
export type ListQuestionsQuery = z.infer<typeof listQuestionsQuerySchema>;
