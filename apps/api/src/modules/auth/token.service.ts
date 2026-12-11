import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { ROLE_KEYS, type RoleKey } from '../roles/permissions.constants.js';

export interface AccessTokenClaims {
  sub: string;
  role: RoleKey;
  org: string;
  /** Session (refresh-token family) id, so logout invalidates the access token too. */
  sid: string;
  /** Must match `user.tokenVersion`; bumped on password change / logout-all / disable. */
  ver: number;
}

const ALGORITHM = 'HS256' as const;

export function signAccessToken(claims: AccessTokenClaims): string {
  const { sub, ...rest } = claims;
  return jwt.sign(rest, env.JWT_ACCESS_SECRET, {
    algorithm: ALGORITHM,
    subject: sub,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    jwtid: randomUUID(),
  });
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: [ALGORITHM],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw AppError.unauthorized('Access token has expired', 'TOKEN_EXPIRED');
    }
    throw AppError.unauthorized('Invalid access token', 'TOKEN_INVALID');
  }

  if (
    typeof payload !== 'object' ||
    typeof payload.sub !== 'string' ||
    typeof payload.org !== 'string' ||
    typeof payload.sid !== 'string' ||
    typeof payload.ver !== 'number' ||
    !ROLE_KEYS.includes(payload.role as RoleKey)
  ) {
    throw AppError.unauthorized('Invalid access token', 'TOKEN_INVALID');
  }
  return {
    sub: payload.sub,
    role: payload.role as RoleKey,
    org: payload.org,
    sid: payload.sid,
    ver: payload.ver,
  };
}

/** Opaque, high-entropy refresh token (384 bits). Only its HMAC is persisted. */
export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

/** Keyed hash, so a leaked database alone cannot be used to forge or look up tokens. */
export function hashRefreshToken(token: string): string {
  return createHmac('sha256', env.JWT_REFRESH_SECRET).update(token).digest('hex');
}

export function generateOneTimeToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: sha256(token) };
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function refreshTokenExpiry(from = new Date()): Date {
  return new Date(from.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}
