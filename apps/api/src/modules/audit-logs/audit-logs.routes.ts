import { Router } from 'express';
import { sendSuccess } from '../../core/response.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import { listAuditLogs } from './audit.service.js';
import { listAuditLogsQuerySchema } from './audit-logs.validators.js';

const list = handle({ query: listAuditLogsQuerySchema }, async ({ query, req, res }) => {
  const { items, meta } = await listAuditLogs(requireAuth(req), query);
  return sendSuccess(res, items, { meta: { pagination: meta } });
});

const router = Router();
router.use(authenticate);
router.get('/', authorize(PERMISSIONS.AUDIT_LOGS_READ), list);

export default router;
