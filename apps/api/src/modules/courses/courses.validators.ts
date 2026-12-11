import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import {
  objectIdSchema,
  publishStatusSchema,
  queryBoolSchema,
  slugSchema,
  tagsSchema,
} from '../../core/validators.js';

const notEmpty = { message: 'Provide at least one field to update' };

// ---------------------------------------------------------------- courses
export const createCourseSchema = z.object({
  title: z.string().trim().min(3).max(200),
  slug: slugSchema.optional(),
  description: z.string().trim().max(10_000).optional(),
  examinations: z.array(objectIdSchema).max(20).optional(),
  instructors: z.array(objectIdSchema).max(20).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  language: z.string().trim().min(2).max(10).optional(),
  tags: tagsSchema.optional(),
  thumbnailUrl: z.url().max(2048).optional(),
  visibility: z.enum(['public', 'organization']).optional(),
  // Super admins only: create the course in another organization.
  organization: objectIdSchema.optional(),
});

export const updateCourseSchema = createCourseSchema
  .omit({ organization: true })
  .extend({ status: publishStatusSchema.optional() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, notEmpty);

export const listCoursesQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  examination: objectIdSchema.optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  status: publishStatusSchema.optional(),
  mine: queryBoolSchema.optional(),
  sort: z.enum(['title', '-title', 'createdAt', '-createdAt', 'publishedAt', '-publishedAt']).optional(),
});

export const courseIdParamsSchema = z.object({ courseId: objectIdSchema });

// ---------------------------------------------------------------- subjects
export const createSubjectSchema = z.object({
  name: z.string().trim().min(2).max(150),
  slug: slugSchema.optional(),
  description: z.string().trim().max(5000).optional(),
  order: z.number().int().min(0).max(10_000).optional(),
});
export const updateSubjectSchema = createSubjectSchema.partial().refine((v) => Object.keys(v).length > 0, notEmpty);
export const subjectIdParamsSchema = z.object({ subjectId: objectIdSchema });

// ---------------------------------------------------------------- chapters
export const createChapterSchema = z.object({
  title: z.string().trim().min(2).max(200),
  slug: slugSchema.optional(),
  description: z.string().trim().max(5000).optional(),
  topics: z.array(z.string().trim().min(1).max(150)).max(100).optional(),
  order: z.number().int().min(0).max(10_000).optional(),
  estimatedMinutes: z.number().int().min(0).max(10_000).optional(),
  status: publishStatusSchema.optional(),
});
export const updateChapterSchema = createChapterSchema.partial().refine((v) => Object.keys(v).length > 0, notEmpty);
export const chapterIdParamsSchema = z.object({ chapterId: objectIdSchema });

// ---------------------------------------------------------------- materials
const materialBase = z.object({
  title: z.string().trim().min(2).max(200),
  type: z.enum(['note', 'document', 'video', 'link']),
  content: z.string().max(200_000).optional(),
  document: objectIdSchema.optional(),
  url: z.url().max(2048).optional(),
  isDownloadable: z.boolean().optional(),
  order: z.number().int().min(0).max(10_000).optional(),
  status: publishStatusSchema.optional(),
});

export const createMaterialSchema = materialBase.superRefine((v, ctx) => {
  if (v.type === 'note' && !v.content) {
    ctx.addIssue({ code: 'custom', path: ['content'], message: 'Notes need content' });
  }
  if ((v.type === 'video' || v.type === 'link') && !v.url) {
    ctx.addIssue({ code: 'custom', path: ['url'], message: 'Videos and links need a url' });
  }
  if (v.type === 'document' && !v.document) {
    ctx.addIssue({ code: 'custom', path: ['document'], message: 'Document materials need a document id' });
  }
});
export const updateMaterialSchema = materialBase
  .omit({ type: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, notEmpty);

// ---------------------------------------------------------------- progress
export const studyTimeSchema = z.object({
  minutes: z.number().int().min(1).max(600),
  course: objectIdSchema.optional(),
  chapter: objectIdSchema.optional(),
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;
export type ListCoursesQuery = z.infer<typeof listCoursesQuerySchema>;
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>;
export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>;
export type CreateChapterInput = z.infer<typeof createChapterSchema>;
export type UpdateChapterInput = z.infer<typeof updateChapterSchema>;
export type CreateMaterialInput = z.infer<typeof createMaterialSchema>;
export type UpdateMaterialInput = z.infer<typeof updateMaterialSchema>;
export type StudyTimeInput = z.infer<typeof studyTimeSchema>;
