import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../core/errors.js';
import { RefreshTokenModel } from '../modules/auth/refresh-token.model.js';
import { verifyAccessToken } from '../modules/auth/token.service.js';
import type { Permission, RoleKey } from '../modules/roles/permissions.constants.js';
import { getRolePermissions } from '../modules/roles/roles.service.js';
import { UserModel } from '../modules/users/user.model.js';

function extractBearer(req: Request): string | null {
  const header = req.get('authorization');
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

/**
 * Verifies the access token AND re-checks the user against the database on every request,
 * so disabling a user, changing their role, logging out or changing a password takes effect
 * immediately rather than when the token expires. Access tokens are only accepted from the
 * Authorization header (never cookies), which keeps the API immune to CSRF.
 */
export const authenticate: RequestHandler = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  const token = extractBearer(req);
  if (!token) throw AppError.unauthorized();

  const claims = verifyAccessToken(token);
  if (!Types.ObjectId.isValid(claims.sub)) {
    throw AppError.unauthorized('Invalid access token', 'TOKEN_INVALID');
  }

  const [user, sessionRevoked] = await Promise.all([
    UserModel.findById(claims.sub, { role: 1, status: 1, organization: 1, tokenVersion: 1 }).lean(),
    RefreshTokenModel.exists({ familyId: claims.sid, revokedAt: { $ne: null } }),
  ]);

  if (!user || user.tokenVersion !== claims.ver || sessionRevoked) {
    throw AppError.unauthorized('Session is no longer valid', 'TOKEN_INVALID');
  }
  if (user.status !== 'active') {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is not active');
  }

  // The role from the database wins over the (possibly stale) role inside the token.
  const role = user.role as RoleKey;
  req.auth = {
    userId: user._id,
    role,
    organizationId: user.organization ?? null,
    permissions: await getRolePermissions(role),
    sessionId: claims.sid,
  };
  next();
};

/** Requires every listed permission. Must be mounted after `authenticate`. */
export function authorize(...required: Permission[]): RequestHandler {
  return (req, _res, next) => {
    const auth = req.auth;
    if (!auth) throw AppError.unauthorized();
    const missing = required.filter((p) => !auth.permissions.has(p));
    if (missing.length > 0) throw AppError.forbidden();
    next();
  };
}

/** Requires at least one of the listed permissions. */
export function authorizeAny(...required: Permission[]): RequestHandler {
  return (req, _res, next) => {
    const auth = req.auth;
    if (!auth) throw AppError.unauthorized();
    if (!required.some((p) => auth.permissions.has(p))) throw AppError.forbidden();
    next();
  };
}
