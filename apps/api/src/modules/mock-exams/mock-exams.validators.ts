import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { objectIdSchema } from '../../core/validators.js';

const sectionSchema = z.object({
  name: z.string().trim().min(1).max(150),
  subject: objectIdSchema.nullable().optional(),
  questions: z.array(objectIdSchema).min(1).max(300),
  marksPerQuestion: z.number().min(0).max(100).default(1),
  negativeMarksPerQuestion: z.number().min(0).max(100).default(0),
  sectionTimeLimitMinutes: z.number().int().min(1).max(600).nullable().optional(),
});

/** Base fields WITHOUT defaults: Zod's .partial() keeps defaults, which would reset fields on PATCH. */
const examFields = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).optional(),
  instructions: z.string().trim().max(20_000).optional(),
  examination: objectIdSchema.nullable().optional(),
  course: objectIdSchema.nullable().optional(),
  sections: z.array(sectionSchema).min(1).max(20),
  durationMinutes: z.number().int().min(1).max(600),
  passingMarks: z.number().min(0).nullable().optional(),
  maxAttempts: z.number().int().min(1).max(50),
  availableFrom: z.coerce.date().nullable().optional(),
  availableUntil: z.coerce.date().nullable().optional(),
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  showResultsImmediately: z.boolean(),
  visibility: z.enum(['public', 'organization']),
});

const examDefaults = {
  maxAttempts: examFields.shape.maxAttempts.default(1),
  shuffleQuestions: examFields.shape.shuffleQuestions.default(false),
  shuffleOptions: examFields.shape.shuffleOptions.default(false),
  showResultsImmediately: examFields.shape.showResultsImmediately.default(true),
  visibility: examFields.shape.visibility.default('organization'),
};

const windowCheck = (v: { availableFrom?: Date | null; availableUntil?: Date | null }, ctx: z.RefinementCtx) => {
  if (v.availableFrom && v.availableUntil && v.availableUntil <= v.availableFrom) {
    ctx.addIssue({ code: 'custom', path: ['availableUntil'], message: 'availableUntil must be after availableFrom' });
  }
};

export const createMockExamSchema = examFields.extend(examDefaults).superRefine(windowCheck);
export const updateMockExamSchema = examFields
  .partial()
  .extend({ status: z.enum(['draft', 'published', 'archived']).optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' })
  .superRefine(windowCheck);

/** Builds a mock exam automatically by sampling approved questions. */
export const autoBuildSchema = z.object({
  title: z.string().trim().min(3).max(200),
  durationMinutes: z.number().int().min(1).max(600),
  examination: objectIdSchema.nullable().optional(),
  sections: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(150),
        bank: objectIdSchema.optional(),
        subject: objectIdSchema.optional(),
        difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
        count: z.number().int().min(1).max(200),
        marksPerQuestion: z.number().min(0).max(100).default(1),
        negativeMarksPerQuestion: z.number().min(0).max(100).default(0),
      }),
    )
    .min(1)
    .max(20),
});

export const listMockExamsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['draft', 'published', 'archived']).optional(),
  examination: objectIdSchema.optional(),
  search: z.string().trim().max(100).optional(),
});

export const examAnswerSchema = z.object({
  question: objectIdSchema,
  selectedOptionKeys: z.array(z.string().regex(/^[A-H]$/)).max(8).optional(),
  markedForReview: z.boolean().optional(),
  visited: z.boolean().optional(),
  timeSpentSeconds: z.number().int().min(0).max(36_000).optional(),
});
export const saveExamAnswersSchema = z.object({ answers: z.array(examAnswerSchema).min(1).max(500) });
export const submitExamSchema = z.object({ answers: z.array(examAnswerSchema).max(500).optional() });

export type CreateMockExamInput = z.infer<typeof createMockExamSchema>;
export type UpdateMockExamInput = z.infer<typeof updateMockExamSchema>;
export type AutoBuildInput = z.infer<typeof autoBuildSchema>;
export type ListMockExamsQuery = z.infer<typeof listMockExamsQuerySchema>;
export type ExamAnswerInput = z.infer<typeof examAnswerSchema>;
