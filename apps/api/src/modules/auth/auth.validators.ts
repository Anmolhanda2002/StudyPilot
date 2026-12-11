import { z } from 'zod';
import {
  emailSchema,
  languageSchema,
  objectIdSchema,
  passwordSchema,
  personNameSchema,
} from '../../core/validators.js';

export const registerSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
  preferredLanguage: languageSchema.optional(),
  examGoals: z.array(objectIdSchema).max(10).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  // No policy checks on login: legacy passwords must still be able to sign in.
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  // Mobile clients send the token in the body; web clients use the httpOnly cookie.
  refreshToken: z.string().min(20).max(256).optional(),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(256),
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({ token: z.string().min(20).max(256) });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from the current password',
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
