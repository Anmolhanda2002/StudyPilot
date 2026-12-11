import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './analytics.service.js';

const router = Router();
router.use(authenticate);

router.get(
  '/me',
  handle({ query: z.object({ days: z.coerce.number().int().min(7).max(365).default(90) }) }, async ({ query, req, res }) =>
    sendSuccess(res, await service.studentAnalytics(requireAuth(req).userId, query.days)),
  ),
);
router.get(
  '/students',
  authorize(PERMISSIONS.STUDENTS_READ),
  handle({ query: service.studentsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listStudents(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
router.get(
  '/students/:id',
  authorize(PERMISSIONS.STUDENTS_READ),
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.getStudentForStaff(requireAuth(req), params.id))),
);
router.get(
  '/organization',
  authorize(PERMISSIONS.ANALYTICS_ORG),
  handle({ query: service.rangeQuerySchema }, async ({ query, req, res }) =>
    sendSuccess(res, await service.organizationAnalytics(requireAuth(req), query)),
  ),
);
router.get(
  '/platform',
  authorize(PERMISSIONS.ANALYTICS_PLATFORM),
  handle({ query: service.rangeQuerySchema }, async ({ query, res }) => sendSuccess(res, await service.platformAnalytics(query))),
);
router.get(
  '/ai-usage',
  authorize(PERMISSIONS.AI_USAGE_READ),
  handle({ query: service.rangeQuerySchema }, async ({ query, req, res }) => sendSuccess(res, await service.aiUsageReport(requireAuth(req), query))),
);

export default router;
