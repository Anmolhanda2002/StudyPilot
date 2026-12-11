import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { emailSchema, languageSchema } from '../../core/validators.js';

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may contain lower-case letters, digits and dashes')
    .max(64),
  contactEmail: emailSchema.optional(),
  settings: z
    .object({
      allowSelfRegistration: z.boolean().optional(),
      defaultLanguage: languageSchema.optional(),
    })
    .optional(),
});

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    status: z.enum(['active', 'suspended']).optional(),
    contactEmail: emailSchema.optional(),
    settings: z
      .object({
        allowSelfRegistration: z.boolean().optional(),
        defaultLanguage: languageSchema.optional(),
      })
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const listOrganizationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['active', 'suspended']).optional(),
  search: z.string().trim().max(100).optional(),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export type ListOrganizationsQuery = z.infer<typeof listOrganizationsQuerySchema>;
