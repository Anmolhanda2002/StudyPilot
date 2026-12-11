import { z } from 'zod';
import { ALL_PERMISSIONS, ROLE_KEYS } from './permissions.constants.js';

export const roleKeyParamsSchema = z.object({ key: z.enum(ROLE_KEYS) });

export const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.enum(ALL_PERMISSIONS)).max(ALL_PERMISSIONS.length),
});

export type UpdateRolePermissionsInput = z.infer<typeof updateRolePermissionsSchema>;
