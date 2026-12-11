import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid id');

export const idParamsSchema = z.object({ id: objectIdSchema });

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Must be a valid email address'));

/**
 * Password policy: 8–128 characters with upper-case, lower-case and a digit. The upper bound
 * prevents hashing-cost abuse with megabyte-long passwords.
 */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[a-z]/, 'Password must contain a lower-case letter')
  .regex(/[A-Z]/, 'Password must contain an upper-case letter')
  .regex(/\d/, 'Password must contain a number');

export const personNameSchema = z.string().trim().min(2).max(100);

export const languageSchema = z.enum(['en', 'hi', 'pa']);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may contain lower-case letters, digits and dashes')
  .max(100);

export const publishStatusSchema = z.enum(['draft', 'published', 'archived']);

export const tagsSchema = z.array(z.string().trim().toLowerCase().min(1).max(40)).max(30);

/** Query-string boolean: accepts true/false/1/0. */
export const queryBoolSchema = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');
