import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { objectIdSchema, queryBoolSchema, slugSchema } from '../../core/validators.js';

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: slugSchema.optional(),
  description: z.string().trim().max(1000).optional(),
  icon: z.string().trim().max(64).optional(),
  order: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
  // Honoured for super admins only; omitted = platform-wide category.
  organization: objectIdSchema.nullable().optional(),
});

export const updateCategorySchema = createCategorySchema
  .omit({ organization: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const listCategoriesQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  includeInactive: queryBoolSchema.optional(),
});

const patternSchema = z.object({
  durationMinutes: z.number().int().min(1).max(1440).optional(),
  totalMarks: z.number().min(0).max(100_000).optional(),
  totalQuestions: z.number().int().min(0).max(10_000).optional(),
  negativeMarking: z.number().min(0).max(100).optional(),
  stages: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
});

export const createExaminationSchema = z.object({
  category: objectIdSchema,
  name: z.string().trim().min(2).max(150),
  slug: slugSchema.optional(),
  shortName: z.string().trim().max(30).optional(),
  description: z.string().trim().max(5000).optional(),
  conductingBody: z.string().trim().max(150).optional(),
  officialUrl: z.url().max(2048).optional(),
  upcomingDates: z
    .array(z.object({ label: z.string().trim().min(1).max(100), date: z.coerce.date() }))
    .max(20)
    .optional(),
  pattern: patternSchema.optional(),
  languages: z.array(z.string().trim().min(2).max(10)).max(20).optional(),
  isActive: z.boolean().optional(),
  organization: objectIdSchema.nullable().optional(),
});

export const updateExaminationSchema = createExaminationSchema
  .omit({ organization: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const listExaminationsQuerySchema = paginationQuerySchema.extend({
  category: objectIdSchema.optional(),
  search: z.string().trim().max(100).optional(),
  includeInactive: queryBoolSchema.optional(),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;
export type CreateExaminationInput = z.infer<typeof createExaminationSchema>;
export type UpdateExaminationInput = z.infer<typeof updateExaminationSchema>;
export type ListExaminationsQuery = z.infer<typeof listExaminationsQuerySchema>;
