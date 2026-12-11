import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { objectIdSchema, queryBoolSchema } from '../../core/validators.js';

const languages = z.enum(['en', 'hi', 'pa']);
const styles = z.enum(['default', 'beginner', 'simple_english']);

export const createConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    mode: z.enum(['general', 'documents', 'course']).default('general'),
    documents: z.array(objectIdSchema).max(20).optional(),
    course: objectIdSchema.optional(),
    language: languages.optional(),
    explanationStyle: styles.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'documents' && !v.documents?.length) {
      ctx.addIssue({ code: 'custom', path: ['documents'], message: 'Select at least one document' });
    }
    if (v.mode === 'course' && !v.course) {
      ctx.addIssue({ code: 'custom', path: ['course'], message: 'Select a course' });
    }
  });

export const updateConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    documents: z.array(objectIdSchema).max(20).optional(),
    language: languages.optional(),
    explanationStyle: styles.optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const listConversationsQuerySchema = paginationQuerySchema.extend({
  archived: queryBoolSchema.optional(),
  search: z.string().trim().max(100).optional(),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(8000),
  stream: z.boolean().optional(),
});

export const feedbackSchema = z.object({ feedback: z.enum(['up', 'down']).nullable() });

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;
export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;
