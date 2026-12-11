import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import {
  emailSchema,
  languageSchema,
  objectIdSchema,
  passwordSchema,
  personNameSchema,
} from '../../core/validators.js';
import { ROLE_KEYS } from '../roles/permissions.constants.js';
import { USER_STATUSES } from './user.model.js';

export const USER_SORT_FIELDS = ['createdAt', 'name', 'email', 'lastLoginAt'] as const;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  role: z.enum(ROLE_KEYS).optional(),
  status: z.enum(USER_STATUSES).optional(),
  organization: objectIdSchema.optional(),
  search: z.string().trim().max(100).optional(),
  sort: z
    .string()
    .regex(/^-?(createdAt|name|email|lastLoginAt)$/)
    .optional(),
});

export const createUserSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(ROLE_KEYS),
  // Only super admins may place a user in a different organization than their own.
  organization: objectIdSchema.optional(),
  assignedInstructors: z.array(objectIdSchema).max(20).optional(),
});

export const updateUserSchema = z
  .object({
    name: personNameSchema.optional(),
    role: z.enum(ROLE_KEYS).optional(),
    status: z.enum(USER_STATUSES).optional(),
    assignedInstructors: z.array(objectIdSchema).max(20).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export const updateProfileSchema = z
  .object({
    name: personNameSchema.optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\s-]{7,20}$/, 'Must be a valid phone number')
      .optional(),
    avatarUrl: z.url({ protocol: /^https$/ }).max(2048).optional(),
    preferredLanguage: languageSchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    examGoals: z.array(objectIdSchema).max(10).optional(),
    dailyGoalMinutes: z.number().int().min(0).max(1440).optional(),
    onboardingCompleted: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
