import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { objectIdSchema } from '../../core/validators.js';

export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  action: z
    .string()
    .trim()
    .regex(/^[a-z0-9._-]+$/i)
    .max(100)
    .optional(),
  actor: objectIdSchema.optional(),
  organization: objectIdSchema.optional(),
  resourceType: z.string().trim().max(60).optional(),
  status: z.enum(['success', 'failure']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
