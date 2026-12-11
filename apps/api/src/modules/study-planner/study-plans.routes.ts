import { Router } from 'express';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as s from './study-plans.service.js';

export const studyPlansRouter = Router();
studyPlansRouter.use(authenticate, authorize(PERMISSIONS.STUDY_PLANS_OWN));

studyPlansRouter.get(
  '/',
  handle({ query: s.listPlansQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await s.listPlans(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
studyPlansRouter.post(
  '/generate',
  handle({ body: s.generatePlanSchema }, async ({ body, req, res }) => {
    const auth = requireAuth(req);
    if (body.useAi && !auth.permissions.has(PERMISSIONS.AI_USE)) body.useAi = false;
    return sendSuccess(res, await s.generatePlan(auth, body, String(req.id)), { status: 201, message: 'Study plan created' });
  }),
);
studyPlansRouter.get(
  '/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await s.getPlan(requireAuth(req), params.id))),
);
studyPlansRouter.patch(
  '/:id',
  handle({ params: idParamsSchema, body: s.updatePlanSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await s.updatePlan(requireAuth(req), params.id, body), { message: 'Study plan updated' }),
  ),
);
studyPlansRouter.delete(
  '/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await s.deletePlan(requireAuth(req), params.id);
    return sendSuccess(res, null, { message: 'Study plan deleted' });
  }),
);
studyPlansRouter.post(
  '/:id/rebalance',
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await s.rebalancePlan(requireAuth(req), params.id), { message: 'Missed sessions rescheduled' }),
  ),
);
studyPlansRouter.post(
  '/:id/sessions',
  handle({ params: idParamsSchema, body: s.createSessionSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await s.addSession(requireAuth(req), params.id, body), { status: 201, message: 'Session added' }),
  ),
);

export const studySessionsRouter = Router();
studySessionsRouter.use(authenticate, authorize(PERMISSIONS.STUDY_PLANS_OWN));

studySessionsRouter.get(
  '/',
  handle({ query: s.sessionsQuerySchema }, async ({ query, req, res }) => sendSuccess(res, await s.listSessions(requireAuth(req), query))),
);
studySessionsRouter.patch(
  '/:id',
  handle({ params: idParamsSchema, body: s.updateSessionSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await s.updateSession(requireAuth(req), params.id, body), { message: 'Session updated' }),
  ),
);
studySessionsRouter.post(
  '/:id/reschedule',
  handle({ params: idParamsSchema, body: s.rescheduleSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await s.rescheduleSession(requireAuth(req), params.id, body), { status: 201, message: 'Session rescheduled' }),
  ),
);
studySessionsRouter.delete(
  '/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await s.deleteSession(requireAuth(req), params.id);
    return sendSuccess(res, null, { message: 'Session deleted' });
  }),
);
