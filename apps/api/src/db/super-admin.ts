import { env } from '../config/env.js';
import { logger } from '../core/logger.js';
import { passwordSchema } from '../core/validators.js';
import { hashPassword } from '../modules/auth/password.service.js';
import { ensureDefaultOrganization } from '../modules/organizations/organizations.service.js';
import { UserModel } from '../modules/users/user.model.js';

/**
 * Creates the first super admin from SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD if it
 * does not exist. Idempotent; never changes an existing account. Returns false when skipped.
 */
export async function ensureSuperAdmin(): Promise<boolean> {
  const email = env.SEED_SUPER_ADMIN_EMAIL;
  const password = env.SEED_SUPER_ADMIN_PASSWORD;
  if (!email || !password) return false;
  const strength = passwordSchema.safeParse(password);
  if (!strength.success) {
    throw new Error(`SEED_SUPER_ADMIN_PASSWORD is too weak: ${strength.error.issues[0]?.message}`);
  }
  const existing = await UserModel.findOne({ email: email.toLowerCase() }).lean();
  if (existing) return true;
  await UserModel.create({
    name: env.SEED_SUPER_ADMIN_NAME,
    email,
    passwordHash: await hashPassword(password),
    role: 'super_admin',
    organization: await ensureDefaultOrganization(),
    emailVerifiedAt: new Date(),
  });
  logger.info({ email }, 'Super admin created');
  return true;
}
