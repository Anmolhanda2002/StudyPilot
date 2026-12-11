import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { sendSuccess } from '../../core/response.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import * as authService from './auth.service.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from './auth.validators.js';

export const REFRESH_COOKIE = 'asp_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

function cookieOptions(expires?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    ...(expires ? { expires } : {}),
  };
}

/**
 * Mobile apps identify themselves with `X-Client-Type: mobile` and keep the refresh token in
 * SecureStore. Browsers never see the refresh token in JavaScript; it lives in an httpOnly,
 * SameSite=Strict cookie scoped to the auth routes.
 */
function clientContext(req: Request): authService.ClientContext {
  const header = req.get('x-client-type')?.toLowerCase();
  return {
    client: header === 'mobile' ? 'mobile' : 'web',
    ip: req.ip,
    userAgent: req.get('user-agent'),
    req,
  };
}

function sendAuthResult(
  res: Response,
  ctx: authService.ClientContext,
  result: authService.AuthResult,
  message: string,
  status = 200,
) {
  const { tokens, user } = result;
  const data: Record<string, unknown> = {
    user,
    accessToken: tokens.accessToken,
    accessTokenExpiresIn: tokens.accessTokenExpiresIn,
  };
  if (ctx.client === 'mobile') {
    data.refreshToken = tokens.refreshToken;
    data.refreshTokenExpiresAt = tokens.refreshTokenExpiresAt;
  } else {
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(tokens.refreshTokenExpiresAt));
  }
  res.setHeader('Cache-Control', 'no-store');
  return sendSuccess(res, data, { message, status });
}

/**
 * Reads the refresh token from the body (mobile) or cookie (web). Cookie-based requests must
 * carry `X-Requested-With: XMLHttpRequest`; browsers cannot add that header cross-site without
 * a CORS preflight, which our CORS allow-list rejects — this is the CSRF defence.
 */
function readRefreshToken(req: Request, bodyToken: string | undefined): string | undefined {
  if (bodyToken) return bodyToken;
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  const cookieToken = cookies?.[REFRESH_COOKIE];
  if (!cookieToken) return undefined;
  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    throw AppError.forbidden('Missing X-Requested-With header');
  }
  return cookieToken;
}

export const register = handle({ body: registerSchema }, async ({ body, req, res }) => {
  const ctx = clientContext(req);
  const result = await authService.register(body, ctx);
  return sendAuthResult(res, ctx, result, 'Account created successfully', 201);
});

export const login = handle({ body: loginSchema }, async ({ body, req, res }) => {
  const ctx = clientContext(req);
  const result = await authService.login(body, ctx);
  return sendAuthResult(res, ctx, result, 'Logged in successfully');
});

export const refresh = handle({ body: refreshSchema }, async ({ body, req, res }) => {
  const ctx = clientContext(req);
  const token = readRefreshToken(req, body.refreshToken);
  if (!token) throw AppError.unauthorized('Refresh token is required', 'TOKEN_INVALID');
  try {
    const result = await authService.refresh(token, ctx);
    return sendAuthResult(res, ctx, result, 'Session refreshed');
  } catch (err) {
    if (ctx.client === 'web') res.clearCookie(REFRESH_COOKIE, cookieOptions());
    throw err;
  }
});

export const logout = handle({ body: refreshSchema }, async ({ body, req, res }) => {
  const ctx = clientContext(req);
  await authService.logout(readRefreshToken(req, body.refreshToken), ctx);
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  return sendSuccess(res, null, { message: 'Logged out successfully' });
});

export const logoutAll = handle({}, async ({ req, res }) => {
  const auth = requireAuth(req);
  await authService.logoutAll(auth.userId, req);
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  return sendSuccess(res, null, { message: 'Logged out from all devices' });
});

export const me = handle({}, async ({ req, res }) => {
  const auth = requireAuth(req);
  return sendSuccess(res, await authService.getCurrentUser(auth.userId));
});

export const changePassword = handle({ body: changePasswordSchema }, async ({ body, req, res }) => {
  const auth = requireAuth(req);
  const ctx = clientContext(req);
  const result = await authService.changePassword(auth.userId, body, ctx);
  return sendAuthResult(res, ctx, result, 'Password changed; other sessions were signed out');
});

export const forgotPassword = handle({ body: forgotPasswordSchema }, async ({ body, req, res }) => {
  const devResetUrl = await authService.forgotPassword(body.email, req);
  return sendSuccess(res, devResetUrl ? { devResetUrl } : null, {
    message: 'If an account exists for this email, a reset link has been sent',
    status: 202,
  });
});

export const resetPassword = handle({ body: resetPasswordSchema }, async ({ body, req, res }) => {
  await authService.resetPassword(body, req);
  return sendSuccess(res, null, { message: 'Password has been reset. Please log in again.' });
});

export const verifyEmail = handle({ body: verifyEmailSchema }, async ({ body, req, res }) => {
  await authService.verifyEmail(body.token, req);
  return sendSuccess(res, null, { message: 'Your email has been verified' });
});

export const resendVerification = handle({}, async ({ req, res }) => {
  const auth = requireAuth(req);
  const devVerifyUrl = await authService.resendVerification(auth.userId);
  return sendSuccess(res, devVerifyUrl ? { devVerifyUrl } : null, {
    message: 'A new verification link has been sent to your email',
    status: 202,
  });
});
