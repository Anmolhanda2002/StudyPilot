/**
 * Seeds the platform: permissions, system roles, default organization and (optionally)
 * a super admin account from SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD.
 *
 *   npm run seed -w @asp/api
 *
 * Safe to run repeatedly. It never overwrites an existing super admin's password.
 */
import { logger } from '../core/logger.js';
import { bootstrapPlatform } from './bootstrap.js';
import { connectDatabase, disconnectDatabase } from './connection.js';
import { ensureSuperAdmin } from './super-admin.js';
import { UserModel } from '../modules/users/user.model.js';

async function seed(): Promise<void> {
  await connectDatabase();
  await bootstrapPlatform();
  await Promise.all(
    Object.values(UserModel.db.models).map((m) => m.syncIndexes()),
  );
  logger.info('Indexes synchronised');

  if (!(await ensureSuperAdmin())) {
    logger.warn('SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD not set; skipping super admin');
  }
}

seed()
  .catch((err: unknown) => {
    logger.fatal({ err }, 'Seed failed');
    process.exitCode = 1;
  })
  .finally(() => void disconnectDatabase());
