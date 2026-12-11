import { Router } from 'express';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './organizations.service.js';
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  updateOrganizationSchema,
} from './organizations.validators.js';

const list = handle({ query: listOrganizationsQuerySchema }, async ({ query, req, res }) => {
  const { items, meta } = await service.listOrganizations(requireAuth(req), query);
  return sendSuccess(res, items, { meta: { pagination: meta } });
});

const getById = handle({ params: idParamsSchema }, async ({ params, req, res }) =>
  sendSuccess(res, await service.getOrganization(requireAuth(req), params.id)),
);

const create = handle({ body: createOrganizationSchema }, async ({ body, req, res }) => {
  const org = await service.createOrganization(requireAuth(req), body);
  await recordAudit({
    action: 'organizations.create',
    organization: org._id,
    resourceType: 'Organization',
    resourceId: org._id,
    req,
  });
  return sendSuccess(res, org, { status: 201, message: 'Organization created successfully' });
});

const update = handle(
  { params: idParamsSchema, body: updateOrganizationSchema },
  async ({ params, body, req, res }) => {
    const org = await service.updateOrganization(params.id, body);
    await recordAudit({
      action: 'organizations.update',
      organization: org._id,
      resourceType: 'Organization',
      resourceId: org._id,
      metadata: { fields: Object.keys(body) },
      req,
    });
    return sendSuccess(res, org, { message: 'Organization updated successfully' });
  },
);

const router = Router();
router.use(authenticate);
router.get('/', authorize(PERMISSIONS.ORGANIZATIONS_READ), list);
router.get('/:id', authorize(PERMISSIONS.ORGANIZATIONS_READ), getById);
router.post('/', authorize(PERMISSIONS.ORGANIZATIONS_MANAGE), create);
router.patch('/:id', authorize(PERMISSIONS.ORGANIZATIONS_MANAGE), update);

export default router;
