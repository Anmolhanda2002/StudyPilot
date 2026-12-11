import { Router, type RequestHandler } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import * as controller from './auth.controller.js';

export function createAuthRouter(authLimiter: RequestHandler): Router {
  const router = Router();

  router.post('/register', authLimiter, controller.register);
  router.post('/login', authLimiter, controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.post('/forgot-password', authLimiter, controller.forgotPassword);
  router.post('/reset-password', authLimiter, controller.resetPassword);
  router.post('/verify-email', authLimiter, controller.verifyEmail);

  router.post('/logout-all', authenticate, controller.logoutAll);
  router.get('/me', authenticate, controller.me);
  router.post('/change-password', authenticate, authLimiter, controller.changePassword);
  router.post('/resend-verification', authenticate, authLimiter, controller.resendVerification);

  return router;
}
