import { logger } from '../core/logger.js';
import { ensureDefaultOrganization } from '../modules/organizations/organizations.service.js';
import { ensureRolesAndPermissions } from '../modules/roles/roles.service.js';
import './models.js';

/**
 * Idempotent platform bootstrap, run on every API start:
 *  - permission catalogue + system roles (custom role permissions are preserved)
 *  - the default organization that self-registered students join
 */
export async function bootstrapPlatform(): Promise<void> {
  await ensureRolesAndPermissions();
  await ensureDefaultOrganization();
  logger.info('Platform bootstrap complete (roles, permissions, default organization)');
}
