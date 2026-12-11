import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { objectIdSchema } from '../../core/validators.js';
import { DOCUMENT_STATUSES } from './document.models.js';

/** Multipart text fields that accompany the uploaded file. */
export const uploadFieldsSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  visibility: z.enum(['private', 'organization', 'course']).optional(),
  course: objectIdSchema.optional(),
});

export const updateDocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    visibility: z.enum(['private', 'organization', 'course']).optional(),
    course: objectIdSchema.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const listDocumentsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(DOCUMENT_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  scope: z.enum(['mine', 'shared', 'all']).default('all'),
  course: objectIdSchema.optional(),
});

export const searchDocumentsSchema = z.object({
  query: z.string().trim().min(2).max(1000),
  documentIds: z.array(objectIdSchema).max(50).optional(),
  course: objectIdSchema.optional(),
  limit: z.number().int().min(1).max(20).default(6),
});

export type UploadFields = z.infer<typeof uploadFieldsSchema>;
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
export type SearchDocumentsInput = z.infer<typeof searchDocumentsSchema>;
