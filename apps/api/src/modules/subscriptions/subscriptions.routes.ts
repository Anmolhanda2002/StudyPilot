import express, { Router } from 'express';
import { paginationQuerySchema } from '../../core/pagination.js';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as s from './subscriptions.service.js';

/** Webhooks need the raw body for signature verification, so they mount before express.json. */
export const paymentWebhooksRouter = Router();
paymentWebhooksRouter.post('/razorpay', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  const result = await s.handleRazorpayWebhook(req.body as Buffer, req.get('x-razorpay-signature'));
  sendSuccess(res, result);
});

export const subscriptionsRouter = Router();
subscriptionsRouter.use(authenticate);

subscriptionsRouter.get('/plans', (_req, res) => {
  sendSuccess(res, s.listPlans());
});
subscriptionsRouter.get('/me', handle({}, async ({ req, res }) => sendSuccess(res, await s.getMySubscription(requireAuth(req)))));
subscriptionsRouter.get('/me/payments', handle({}, async ({ req, res }) => sendSuccess(res, await s.myPayments(requireAuth(req)))));
subscriptionsRouter.post(
  '/checkout',
  handle({ body: s.checkoutSchema }, async ({ body, req, res }) => sendSuccess(res, await s.checkout(requireAuth(req), body.plan), { status: 201 })),
);
subscriptionsRouter.post(
  '/confirm',
  handle({ body: s.confirmSchema }, async ({ body, req, res }) =>
    sendSuccess(res, await s.confirmPayment(requireAuth(req), body), { message: 'Payment confirmed' }),
  ),
);
subscriptionsRouter.post(
  '/cancel',
  handle({}, async ({ req, res }) =>
    sendSuccess(res, await s.cancelSubscription(requireAuth(req)), { message: 'Your plan will not renew after this period' }),
  ),
);

// ---- administration
subscriptionsRouter.get(
  '/',
  authorize(PERMISSIONS.SUBSCRIPTIONS_MANAGE),
  handle({ query: s.listSubscriptionsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await s.listSubscriptions(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
subscriptionsRouter.get(
  '/payments',
  authorize(PERMISSIONS.SUBSCRIPTIONS_MANAGE),
  handle({ query: paginationQuerySchema }, async ({ query, req, res }) => {
    const { items, meta, revenue } = await s.listPayments(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta, revenue } });
  }),
);
subscriptionsRouter.put(
  '/users/:id',
  authorize(PERMISSIONS.SUBSCRIPTIONS_MANAGE),
  handle({ params: idParamsSchema, body: s.assignPlanSchema }, async ({ params, body, req, res }) => {
    const sub = await s.assignPlan(requireAuth(req), params.id, body);
    await recordAudit({ action: 'subscriptions.assign', resourceType: 'User', resourceId: params.id, metadata: { plan: body.plan }, req });
    return sendSuccess(res, sub, { message: 'Plan assigned' });
  }),
);
