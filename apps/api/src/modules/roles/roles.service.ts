import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { PermissionModel } from './permission.model.js';
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_DEFINITIONS,
  PERMISSION_DESCRIPTIONS,
  ROLE_KEYS,
  type Permission,
  type RoleKey,
} from './permissions.constants.js';
import { RoleModel } from './role.model.js';

const CACHE_TTL_MS = 30_000;
let cache: { loadedAt: number; map: Map<RoleKey, ReadonlySet<Permission>> } | null = null;

/**
 * Resolves the permission set for a role. Results are cached per process for 30s, so a
 * permission change made through the API reaches every instance within that window
 * (and immediately on the instance that made it).
 */
export async function getRolePermissions(role: RoleKey): Promise<ReadonlySet<Permission>> {
  if (!cache || Date.now() - cache.loadedAt > CACHE_TTL_MS) {
    const roles = await RoleModel.find({}, { key: 1, permissions: 1 }).lean();
    const map = new Map<RoleKey, ReadonlySet<Permission>>();
    for (const r of roles) map.set(r.key as RoleKey, new Set(r.permissions as Permission[]));
    cache = { loadedAt: Date.now(), map };
  }
  const perms = cache.map.get(role);
  if (!perms) {
    // Fail closed: an unknown or unseeded role gets no permissions at all.
    logger.warn({ role }, 'Role not found in database; denying all permissions');
    return new Set();
  }
  return perms;
}

export function invalidateRoleCache(): void {
  cache = null;
}

/**
 * Idempotent bootstrap of the permission catalogue and system roles.
 * Existing role customisations are preserved; only super_admin is forced to hold everything.
 */
export async function ensureRolesAndPermissions(): Promise<void> {
  await PermissionModel.bulkWrite(
    ALL_PERMISSIONS.map((key) => ({
      updateOne: {
        filter: { key },
        update: { $set: { key, ...PERMISSION_DESCRIPTIONS[key] } },
        upsert: true,
      },
    })),
  );
  await PermissionModel.deleteMany({ key: { $nin: ALL_PERMISSIONS } });

  await RoleModel.bulkWrite(
    ROLE_KEYS.map((key) => {
      const def = DEFAULT_ROLE_DEFINITIONS[key];
      return key === 'super_admin'
        ? {
            updateOne: {
              filter: { key },
              update: {
                $set: { permissions: ALL_PERMISSIONS, isSystem: true },
                $setOnInsert: { name: def.name, description: def.description },
              },
              upsert: true,
            },
          }
        : {
            updateOne: {
              filter: { key },
              update: {
                $setOnInsert: {
                  name: def.name,
                  description: def.description,
                  permissions: def.permissions,
                  isSystem: true,
                },
              },
              upsert: true,
            },
          };
    }),
  );
  invalidateRoleCache();
}

export async function listRoles() {
  return RoleModel.find({}, { __v: 0 }).sort({ key: 1 }).lean();
}

export async function listPermissions() {
  return PermissionModel.find({}, { __v: 0 }).sort({ group: 1, key: 1 }).lean();
}

export async function updateRolePermissions(key: RoleKey, permissions: Permission[]) {
  if (key === 'super_admin') {
    throw AppError.badRequest('The super_admin role always holds every permission');
  }
  const role = await RoleModel.findOneAndUpdate(
    { key },
    { $set: { permissions: [...new Set(permissions)] } },
    { new: true, projection: { __v: 0 } },
  ).lean();
  if (!role) throw AppError.notFound('Role');
  invalidateRoleCache();
  return role;
}
