import { Router } from 'express';
import { sendSuccess } from '../../core/response.js';
import { authenticate } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { getStudentDashboard } from './dashboard.service.js';

const router = Router();
router.use(authenticate);

// Any authenticated user has a personal learning dashboard; it only ever reads their own data.
router.get(
  '/',
  handle({}, async ({ req, res }) => sendSuccess(res, await getStudentDashboard(requireAuth(req)))),
);

export default router;
