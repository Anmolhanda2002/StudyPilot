import { Router } from 'express';
import { sendSuccess } from '../../core/response.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from './permissions.constants.js';
import * as rolesService from './roles.service.js';
import { roleKeyParamsSchema, updateRolePermissionsSchema } from './roles.validators.js';

const listRoles = handle({}, async ({ res }) => sendSuccess(res, await rolesService.listRoles()));

const listPermissions = handle({}, async ({ res }) =>
  sendSuccess(res, await rolesService.listPermissions()),
);

const updateRole = handle(
  { params: roleKeyParamsSchema, body: updateRolePermissionsSchema },
  async ({ params, body, req, res }) => {
    const role = await rolesService.updateRolePermissions(params.key, body.permissions);
    await recordAudit({
      action: 'roles.update_permissions',
      resourceType: 'Role',
      resourceId: params.key,
      metadata: { permissions: body.permissions },
      req,
    });
    return sendSuccess(res, role, { message: 'Role permissions updated' });
  },
);

export const rolesRouter = Router();
rolesRouter.use(authenticate);
rolesRouter.get('/', authorize(PERMISSIONS.ROLES_READ), listRoles);
rolesRouter.patch('/:key', authorize(PERMISSIONS.ROLES_MANAGE), updateRole);

export const permissionsRouter = Router();
permissionsRouter.use(authenticate);
permissionsRouter.get('/', authorize(PERMISSIONS.ROLES_READ), listPermissions);
