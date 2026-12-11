import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { mailer } from '../../core/mailer.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { resolveActiveExaminations } from '../examinations/examinations.service.js';
import { getDefaultOrganization } from '../organizations/organizations.service.js';
import type { RoleKey } from '../roles/permissions.constants.js';
import { getRolePermissions } from '../roles/roles.service.js';
import { SubscriptionModel } from '../subscriptions/subscription.models.js';
import { UserModel, type UserDocument } from '../users/user.model.js';
import { toPublicUser, type PublicUser } from '../users/user.serializer.js';
import type {
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from './auth.validators.js';
import {
  burnPasswordVerification,
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
} from './password.service.js';
import { passwordResetEmail, verifyEmail as verifyEmailMessage, welcomeEmail } from './auth.emails.js';
import { RefreshTokenModel } from './refresh-token.model.js';
import {
  generateOneTimeToken,
  generateRefreshToken,
  hashRefreshToken,
  refreshTokenExpiry,
  sha256,
  signAccessToken,
} from './token.service.js';

export type ClientType = 'web' | 'mobile' | 'unknown';

export interface ClientContext {
  client: ClientType;
  ip?: string | undefined;
  userAgent?: string | undefined;
  req?: Request;
}

export interface SessionTokens {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

export interface AuthResult {
  user: PublicUser;
  tokens: SessionTokens;
}

type SessionUser = Pick<UserDocument, '_id' | 'role' | 'organization' | 'tokenVersion'>;

async function issueSession(
  user: SessionUser,
  ctx: ClientContext,
  familyId: string = randomUUID(),
): Promise<SessionTokens> {
  const refreshToken = generateRefreshToken();
  const refreshTokenExpiresAt = refreshTokenExpiry();
  await RefreshTokenModel.create({
    user: user._id,
    tokenHash: hashRefreshToken(refreshToken),
    familyId,
    expiresAt: refreshTokenExpiresAt,
    client: ctx.client,
    userAgent: ctx.userAgent?.slice(0, 512),
    ip: ctx.ip,
  });
  const accessToken = signAccessToken({
    sub: String(user._id),
    role: user.role as RoleKey,
    org: String(user.organization),
    sid: familyId,
    ver: user.tokenVersion,
  });
  return {
    accessToken,
    accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
    refreshTokenExpiresAt,
  };
}

async function revokeFamily(familyId: string, reason: 'logout' | 'reuse_detected') {
  await RefreshTokenModel.updateMany(
    { familyId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  );
}

/** Revokes every session of a user and invalidates outstanding access tokens. */
export async function revokeAllSessions(
  userId: Types.ObjectId,
  reason: 'logout_all' | 'password_changed' | 'admin' | 'disabled',
): Promise<void> {
  await Promise.all([
    RefreshTokenModel.updateMany(
      { user: userId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: reason } },
    ),
    UserModel.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } }),
  ]);
}

export async function register(input: RegisterInput, ctx: ClientContext): Promise<AuthResult> {
  const org = await getDefaultOrganization();
  if (!org.settings?.allowSelfRegistration) {
    throw AppError.forbidden('Self-registration is currently disabled');
  }

  const existing = await UserModel.exists({ email: input.email }).setOptions({ withDeleted: true });
  if (existing) throw AppError.conflict('An account with this email already exists');

  const examGoals = await resolveActiveExaminations(input.examGoals);
  const user = await UserModel.create({
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    role: 'student',
    organization: org._id,
    preferredLanguage: input.preferredLanguage ?? 'en',
    examGoals,
    lastLoginAt: new Date(),
  });

  await SubscriptionModel.create({
    user: user._id,
    organization: org._id,
    plan: 'free',
    status: 'active',
    currentPeriodStart: new Date(),
  });

  const tokens = await issueSession(user, ctx);
  // Welcome + verification email. A mail failure must never fail the sign-up itself.
  await sendVerificationEmail(user, 'welcome');
  await recordAudit({
    action: 'auth.register',
    actor: { id: user._id, role: user.role, email: user.email },
    organization: org._id,
    resourceType: 'User',
    resourceId: user._id,
    ...(ctx.req ? { req: ctx.req } : {}),
  });
  return { user: toPublicUser(user.toObject(), await getRolePermissions('student')), tokens };
}

export async function login(input: LoginInput, ctx: ClientContext): Promise<AuthResult> {
  const user = await UserModel.findOne({ email: input.email }).select(
    '+passwordHash +failedLoginAttempts +lockUntil',
  );

  const invalid = AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  const auditFailure = (reason: string, userId?: Types.ObjectId) =>
    recordAudit({
      action: 'auth.login',
      status: 'failure',
      actor: userId ? { id: userId, email: input.email } : null,
      metadata: { reason, email: input.email },
      ...(ctx.req ? { req: ctx.req } : {}),
    });

  if (!user) {
    await burnPasswordVerification(input.password);
    await auditFailure('unknown_email');
    throw invalid;
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    await auditFailure('locked', user._id);
    throw new AppError(
      423,
      'ACCOUNT_LOCKED',
      'Too many failed attempts. The account is temporarily locked; try again later.',
    );
  }

  const ok = await verifyPassword(user.passwordHash, input.password);
  if (!ok) {
    const attempts = (user.failedLoginAttempts ?? 0) + 1;
    const lock = attempts >= env.MAX_FAILED_LOGINS;
    await UserModel.updateOne(
      { _id: user._id },
      lock
        ? {
            $set: {
              failedLoginAttempts: 0,
              lockUntil: new Date(Date.now() + env.LOCKOUT_MINUTES * 60_000),
            },
          }
        : { $set: { failedLoginAttempts: attempts } },
    );
    await auditFailure(lock ? 'bad_password_locked' : 'bad_password', user._id);
    throw invalid;
  }

  // Status is checked only after the password, so it cannot be used to enumerate accounts.
  if (user.status !== 'active') {
    await auditFailure(`status_${user.status}`, user._id);
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is not active');
  }

  const update: Record<string, unknown> = {
    failedLoginAttempts: 0,
    lockUntil: null,
    lastLoginAt: new Date(),
  };
  if (passwordNeedsRehash(user.passwordHash)) {
    update.passwordHash = await hashPassword(input.password);
  }
  await UserModel.updateOne({ _id: user._id }, { $set: update });

  const tokens = await issueSession(user, ctx);
  await recordAudit({
    action: 'auth.login',
    actor: { id: user._id, role: user.role, email: user.email },
    organization: user.organization,
    metadata: { client: ctx.client },
    ...(ctx.req ? { req: ctx.req } : {}),
  });
  const permissions = await getRolePermissions(user.role as RoleKey);
  return { user: toPublicUser({ ...user.toObject(), lastLoginAt: update.lastLoginAt as Date }, permissions), tokens };
}

/**
 * Refresh-token rotation with reuse detection.
 *
 * The presented token is consumed atomically (`usedAt` set only if it was unused), so two
 * concurrent refreshes with the same token cannot both succeed. Replaying an already-rotated
 * token while its session is still alive means the token was copied: the whole session family
 * is revoked. Tokens from an already-revoked session are simply rejected.
 */
export async function refresh(rawToken: string, ctx: ClientContext): Promise<AuthResult> {
  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();

  const consumed = await RefreshTokenModel.findOneAndUpdate(
    { tokenHash, usedAt: null, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { new: true },
  ).lean();

  if (!consumed) {
    const known = await RefreshTokenModel.findOne({ tokenHash }).lean();
    if (known && known.usedAt && !known.revokedAt && known.expiresAt > now) {
      await revokeFamily(known.familyId, 'reuse_detected');
      logger.warn({ userId: String(known.user), familyId: known.familyId }, 'Refresh token reuse detected');
      await recordAudit({
        action: 'auth.refresh_token_reuse',
        status: 'failure',
        actor: { id: known.user },
        resourceType: 'Session',
        resourceId: known.familyId,
        ...(ctx.req ? { req: ctx.req } : {}),
      });
      throw AppError.unauthorized(
        'Refresh token has already been used; the session was revoked for safety',
        'TOKEN_REUSED',
      );
    }
    throw AppError.unauthorized('Invalid or expired refresh token', 'TOKEN_INVALID');
  }

  const user = await UserModel.findById(consumed.user);
  if (!user || user.status !== 'active') {
    await revokeFamily(consumed.familyId, 'logout');
    throw AppError.unauthorized('Session is no longer valid', 'TOKEN_INVALID');
  }

  const tokens = await issueSession(user, ctx, consumed.familyId);
  const permissions = await getRolePermissions(user.role as RoleKey);
  return { user: toPublicUser(user.toObject(), permissions), tokens };
}

/** Ends one session (the refresh-token family). Unknown tokens are ignored: logout is idempotent. */
export async function logout(rawToken: string | undefined, ctx: ClientContext): Promise<void> {
  if (!rawToken) return;
  const token = await RefreshTokenModel.findOne({ tokenHash: hashRefreshToken(rawToken) }).lean();
  if (!token) return;
  await revokeFamily(token.familyId, 'logout');
  await recordAudit({
    action: 'auth.logout',
    actor: { id: token.user },
    resourceType: 'Session',
    resourceId: token.familyId,
    ...(ctx.req ? { req: ctx.req } : {}),
  });
}

export async function logoutAll(userId: Types.ObjectId, req?: Request): Promise<void> {
  await revokeAllSessions(userId, 'logout_all');
  await recordAudit({ action: 'auth.logout_all', actor: { id: userId }, ...(req ? { req } : {}) });
}

export async function getCurrentUser(userId: Types.ObjectId): Promise<PublicUser> {
  const user = await UserModel.findById(userId).lean();
  if (!user) throw AppError.notFound('User');
  return toPublicUser(user, await getRolePermissions(user.role as RoleKey));
}

export async function changePassword(
  userId: Types.ObjectId,
  input: ChangePasswordInput,
  ctx: ClientContext,
): Promise<AuthResult> {
  const user = await UserModel.findById(userId).select('+passwordHash');
  if (!user) throw AppError.notFound('User');
  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw AppError.unauthorized('Current password is incorrect', 'INVALID_CREDENTIALS');
  }

  user.passwordHash = await hashPassword(input.newPassword);
  user.passwordChangedAt = new Date();
  await user.save();
  await revokeAllSessions(user._id, 'password_changed');

  // Re-read tokenVersion after the bump and give the caller a fresh session.
  const fresh = await UserModel.findById(user._id);
  if (!fresh) throw AppError.notFound('User');
  const tokens = await issueSession(fresh, ctx);
  await recordAudit({
    action: 'auth.password_changed',
    actor: { id: user._id, role: user.role },
    organization: user.organization,
    ...(ctx.req ? { req: ctx.req } : {}),
  });
  return {
    user: toPublicUser(fresh.toObject(), await getRolePermissions(fresh.role as RoleKey)),
    tokens,
  };
}

/**
 * Always resolves the same way whether or not the email exists (no account enumeration).
 * Local development only (NODE_ENV=development with MAIL_TRANSPORT=log, where no email is really
 * sent): returns the reset link so the UI can show it. Returns undefined in every other setup.
 */
export async function forgotPassword(email: string, req?: Request): Promise<string | undefined> {
  const user = await UserModel.findOne({ email, status: 'active' }, { _id: 1, name: 1, email: 1 });
  if (!user) return undefined;

  const { token, hash } = generateOneTimeToken();
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60_000);
  await UserModel.updateOne({ _id: user._id }, { $set: { passwordReset: { tokenHash: hash, expiresAt } } });

  const link = `${env.APP_WEB_URL.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    await mailer.send(passwordResetEmail(user.email, user.name, link, env.PASSWORD_RESET_TTL_MINUTES));
  } catch (err) {
    logger.error({ err }, 'Failed to send password reset email');
  }
  await recordAudit({
    action: 'auth.password_reset_requested',
    actor: { id: user._id },
    ...(req ? { req } : {}),
  });
  return env.NODE_ENV === 'development' && env.MAIL_TRANSPORT === 'log' ? link : undefined;
}

export async function resetPassword(input: ResetPasswordInput, req?: Request): Promise<void> {
  const user = await UserModel.findOne({
    'passwordReset.tokenHash': sha256(input.token),
    'passwordReset.expiresAt': { $gt: new Date() },
  }).select('+passwordReset');
  if (!user) throw AppError.badRequest('This reset link is invalid or has expired');

  await UserModel.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash: await hashPassword(input.password),
        passwordChangedAt: new Date(),
        passwordReset: null,
        failedLoginAttempts: 0,
        lockUntil: null,
      },
    },
  );
  await revokeAllSessions(user._id, 'password_changed');
  await recordAudit({
    action: 'auth.password_reset',
    actor: { id: user._id, role: user.role },
    organization: user.organization,
    ...(req ? { req } : {}),
  });
}

// ------------------------------------------------------------------ email verification

const isLocalMailDev = () => env.NODE_ENV === 'development' && env.MAIL_TRANSPORT === 'log';

/**
 * Issues a fresh verification token (replacing any earlier one) and emails the link.
 * Returns the link in local development only (MAIL_TRANSPORT=log), where no email is really sent.
 */
async function sendVerificationEmail(
  user: { _id: Types.ObjectId; name: string; email: string },
  kind: 'welcome' | 'verify',
): Promise<string | undefined> {
  const { token, hash } = generateOneTimeToken();
  const ttlHours = env.EMAIL_VERIFICATION_TTL_HOURS;
  await UserModel.updateOne(
    { _id: user._id },
    { $set: { emailVerification: { tokenHash: hash, expiresAt: new Date(Date.now() + ttlHours * 3_600_000) } } },
  );
  const link = `${env.APP_WEB_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
  const message = kind === 'welcome' ? welcomeEmail(user.email, user.name, link, ttlHours) : verifyEmailMessage(user.email, user.name, link, ttlHours);
  try {
    await mailer.send(message);
  } catch (err) {
    logger.error({ err, userId: String(user._id) }, 'Failed to send verification email');
  }
  return isLocalMailDev() ? link : undefined;
}

/** Sends a new verification link to the signed-in user. */
export async function resendVerification(userId: Types.ObjectId | string): Promise<string | undefined> {
  const user = await UserModel.findById(userId, { name: 1, email: 1, emailVerifiedAt: 1 });
  if (!user) throw AppError.notFound('User');
  if (user.emailVerifiedAt) throw AppError.badRequest('Your email is already verified');
  return sendVerificationEmail(user, 'verify');
}

/** Confirms an email address from the emailed token. Tokens are single-use. */
export async function verifyEmail(token: string, req?: Request): Promise<void> {
  const user = await UserModel.findOneAndUpdate(
    { 'emailVerification.tokenHash': sha256(token), 'emailVerification.expiresAt': { $gt: new Date() } },
    { $set: { emailVerifiedAt: new Date(), emailVerification: null } },
    { projection: { _id: 1, role: 1, organization: 1 } },
  );
  if (!user) throw AppError.badRequest('This verification link is invalid or has expired');
  await recordAudit({
    action: 'auth.email_verified',
    actor: { id: user._id, role: user.role },
    organization: user.organization,
    ...(req ? { req } : {}),
  });
}
