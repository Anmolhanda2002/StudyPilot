import { Router } from 'express';
import { z } from 'zod';
import { paginationQuerySchema } from '../../core/pagination.js';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema, objectIdSchema, queryBoolSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './notifications.service.js';

export const listNotificationsQuerySchema = paginationQuerySchema.extend({ unread: queryBoolSchema.optional() });
export const deviceSchema = z.object({
  token: z.string().trim().regex(/^(ExponentPushToken|ExpoPushToken)\[[\w-]+\]$/, 'Must be an Expo push token'),
  platform: z.enum(['ios', 'android', 'web']),
});
export const announcementSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(1).max(2000),
  roles: z.array(z.enum(['student', 'instructor', 'admin'])).min(1).optional(),
  organization: objectIdSchema.optional(),
  email: z.boolean().optional(),
});

const router = Router();
router.use(authenticate);

router.get(
  '/',
  handle({ query: listNotificationsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta, unread } = await service.listNotifications(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta, unread } });
  }),
);
router.post(
  '/read-all',
  handle({}, async ({ req, res }) => sendSuccess(res, await service.markAllRead(requireAuth(req)))),
);
router.post(
  '/devices',
  handle({ body: deviceSchema }, async ({ body, req, res }) => {
    await service.registerDevice(requireAuth(req), body.token, body.platform);
    return sendSuccess(res, null, { message: 'Device registered' });
  }),
);
router.delete(
  '/devices',
  handle({ body: deviceSchema.pick({ token: true }) }, async ({ body, req, res }) => {
    await service.unregisterDevice(requireAuth(req), body.token);
    return sendSuccess(res, null, { message: 'Device removed' });
  }),
);
router.post(
  '/announcements',
  authorize(PERMISSIONS.USERS_MANAGE),
  handle({ body: announcementSchema }, async ({ body, req, res }) => {
    const result = await service.sendAnnouncement(requireAuth(req), body);
    await recordAudit({ action: 'notifications.announce', metadata: { recipients: result.recipients, title: body.title }, req });
    return sendSuccess(res, result, { status: 201, message: 'Announcement sent' });
  }),
);
router.post(
  '/:id/read',
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.markRead(requireAuth(req), params.id)),
  ),
);
router.delete(
  '/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await service.deleteNotification(requireAuth(req), params.id);
    return sendSuccess(res, null, { message: 'Notification deleted' });
  }),
);

export default router;
