import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { mailer } from '../src/core/mailer.js';
import { AuditLogModel } from '../src/modules/audit-logs/audit-log.model.js';
import { RefreshTokenModel } from '../src/modules/auth/refresh-token.model.js';
import { SubscriptionModel } from '../src/modules/subscriptions/subscription.models.js';
import { UserModel } from '../src/modules/users/user.model.js';
import {
  PASSWORD,
  bearer,
  buildApp,
  createAndLogin,
  createUser,
  login,
  useTestDatabase,
} from './helpers.js';

useTestDatabase();
const app = buildApp();

const registration = {
  name: 'Asha Verma',
  email: 'Asha@Example.com',
  password: 'Sup3rSecret',
};

function refreshCookie(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith('asp_rt='));
}

describe('POST /auth/register', () => {
  it('creates a student, a free subscription and a web session cookie', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(registration);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const { user, accessToken, refreshToken } = res.body.data;
    expect(user.email).toBe('asha@example.com');
    expect(user.role).toBe('student');
    expect(user.permissions).toContain('ai:use');
    expect(user).not.toHaveProperty('passwordHash');
    expect(accessToken).toBeTypeOf('string');
    // Web clients never receive the refresh token in JavaScript-readable form.
    expect(refreshToken).toBeUndefined();
    const cookie = refreshCookie(res);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);

    const stored = await UserModel.findOne({ email: 'asha@example.com' }).select('+passwordHash');
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await SubscriptionModel.countDocuments({ user: stored?._id, plan: 'free' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'auth.register' })).toBe(1);
  });

  it('rejects duplicate emails (case-insensitive) with 409', async () => {
    await request(app).post('/api/v1/auth/register').send(registration).expect(201);
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...registration, email: 'ASHA@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('enforces the password policy with field-level details', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...registration, password: 'weak' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ location: 'body', path: 'password' })]),
    );
  });

  it('ignores attempts to self-assign a privileged role', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...registration, role: 'super_admin', organization: '64b000000000000000000000' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('student');
  });

  it('rejects NoSQL operator injection in credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(422);
  });
});

describe('POST /auth/login', () => {
  it('returns tokens; mobile clients receive the refresh token in the body', async () => {
    const user = await createUser();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Client-Type', 'mobile')
      .send({ email: user.email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.refreshToken).toBeTypeOf('string');
    expect(refreshCookie(res)).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('gives the same answer for an unknown email and a wrong password', async () => {
    const user = await createUser();
    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'Wr0ngPassword' });
    const unknown = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'Wr0ngPassword' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('locks the account after repeated failures, even for the right password', async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: 'Wr0ngPassword' })
        .expect(401);
    }
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD });
    expect(res.status).toBe(423);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('rejects disabled accounts', async () => {
    const user = await createUser({ status: 'disabled' });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });
});

describe('access tokens & protected routes', () => {
  it('requires a bearer token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: { code: 'UNAUTHORIZED' } });
  });

  it('returns the current user with effective permissions', async () => {
    const { accessToken, user } = await createAndLogin(app);
    const res = await request(app).get('/api/v1/auth/me').set(bearer(accessToken));
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(String(user._id));
    expect(res.body.data.permissions).toEqual(expect.arrayContaining(['exams:attempt']));
  });

  it('rejects tokens signed with another secret, alg=none and expired tokens', async () => {
    const { accessToken } = await createAndLogin(app);
    const claims = jwt.decode(accessToken) as jwt.JwtPayload;

    const forged = jwt.sign({ ...claims, role: 'super_admin' }, 'x'.repeat(40));
    const none = jwt.sign({ ...claims }, '', { algorithm: 'none' });
    const expired = jwt.sign(
      { ...claims, exp: Math.floor(Date.now() / 1000) - 10 },
      process.env.JWT_ACCESS_SECRET!,
    );

    for (const token of [forged, none]) {
      const res = await request(app).get('/api/v1/auth/me').set(bearer(token));
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('TOKEN_INVALID');
    }
    const res = await request(app).get('/api/v1/auth/me').set(bearer(expired));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });
});

describe('refresh-token rotation', () => {
  it('rotates tokens and detects reuse of a consumed token', async () => {
    const { refreshToken: first } = await createAndLogin(app);

    const r1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken: first });
    expect(r1.status).toBe(200);
    const second = r1.body.data.refreshToken as string;
    const secondAccess = r1.body.data.accessToken as string;
    expect(second).not.toBe(first);
    await request(app).get('/api/v1/auth/me').set(bearer(secondAccess)).expect(200);

    // Replaying the first token = theft signal → the whole session family is revoked.
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken: first });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('TOKEN_REUSED');

    const afterTheft = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken: second });
    expect(afterTheft.status).toBe(401);
    expect(afterTheft.body.error.code).toBe('TOKEN_INVALID');
    await request(app).get('/api/v1/auth/me').set(bearer(secondAccess)).expect(401);
    expect(await AuditLogModel.countDocuments({ action: 'auth.refresh_token_reuse' })).toBe(1);
  });

  it('lets only one of two concurrent refreshes with the same token succeed', async () => {
    const { refreshToken } = await createAndLogin(app);
    const send = () =>
      request(app)
        .post('/api/v1/auth/refresh')
        .set('X-Client-Type', 'mobile')
        .send({ refreshToken });
    const results = await Promise.all([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('never stores raw refresh tokens', async () => {
    const { refreshToken } = await createAndLogin(app);
    const rows = await RefreshTokenModel.find().lean();
    expect(rows.length).toBe(1);
    expect(rows[0]!.tokenHash).not.toBe(refreshToken);
    expect(rows[0]!.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('uses the httpOnly cookie for web clients and requires the CSRF header', async () => {
    const user = await createUser();
    const agent = request.agent(app);
    await agent
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(200);

    const noHeader = await agent.post('/api/v1/auth/refresh').send({});
    expect(noHeader.status).toBe(403);

    const ok = await agent
      .post('/api/v1/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({});
    expect(ok.status).toBe(200);
    expect(ok.body.data.refreshToken).toBeUndefined();
    expect(refreshCookie(ok)).toBeDefined();
  });

  it('rejects unknown refresh tokens', async () => {
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken: 'a'.repeat(64) });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALID');
  });
});

describe('logout', () => {
  it('revokes the session: refresh fails and the access token stops working', async () => {
    const { accessToken, refreshToken } = await createAndLogin(app);
    await request(app)
      .post('/api/v1/auth/logout')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken })
      .expect(200);

    await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken })
      .expect(401);
    await request(app).get('/api/v1/auth/me').set(bearer(accessToken)).expect(401);
  });

  it('logout-all ends every session of the user', async () => {
    const user = await createUser();
    const a = await login(app, user.email);
    const b = await login(app, user.email);
    await request(app).post('/api/v1/auth/logout-all').set(bearer(a.accessToken)).expect(200);
    await request(app).get('/api/v1/auth/me').set(bearer(b.accessToken)).expect(401);
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken: b.refreshToken })
      .expect(401);
  });
});

describe('password management', () => {
  it('change-password requires the current password and signs out other sessions', async () => {
    const user = await createUser();
    const a = await login(app, user.email);
    const b = await login(app, user.email);

    await request(app)
      .post('/api/v1/auth/change-password')
      .set(bearer(a.accessToken))
      .send({ currentPassword: 'Wr0ngPassword', newPassword: 'N3wPassword!' })
      .expect(401);

    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .set(bearer(a.accessToken))
      .set('X-Client-Type', 'mobile')
      .send({ currentPassword: PASSWORD, newPassword: 'N3wPassword!' });
    expect(res.status).toBe(200);

    await request(app).get('/api/v1/auth/me').set(bearer(b.accessToken)).expect(401);
    await request(app).get('/api/v1/auth/me').set(bearer(a.accessToken)).expect(401);
    await request(app).get('/api/v1/auth/me').set(bearer(res.body.data.accessToken)).expect(200);
    await login(app, user.email, 'N3wPassword!');
  });

  it('forgot/reset password works once and does not reveal whether an email exists', async () => {
    const send = vi.spyOn(mailer, 'send');
    const user = await createUser();
    const session = await login(app, user.email);

    const unknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'missing@example.com' });
    const known = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: user.email });
    expect(unknown.status).toBe(202);
    expect(known.status).toBe(202);
    expect(unknown.body.message).toBe(known.body.message);
    expect(send).toHaveBeenCalledTimes(1);

    const text = send.mock.calls[0]![0].text;
    const token = decodeURIComponent(/token=([^\s]+)/.exec(text)![1]!);

    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'Res3tPassword' })
      .expect(200);
    await request(app).get('/api/v1/auth/me').set(bearer(session.accessToken)).expect(401);
    await login(app, user.email, 'Res3tPassword');

    // Tokens are single-use.
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'An0therPassword' })
      .expect(400);
    send.mockRestore();
  });
});

describe('email verification', () => {
  const tokenFrom = (text: string) =>
    decodeURIComponent(/verify-email\?token=([^\s]+)/.exec(text)![1]!);

  it('sends a welcome email with a verification link on sign-up, and the link verifies once', async () => {
    const send = vi.spyOn(mailer, 'send');
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'mobile')
      .send({ ...registration, email: 'verify-me@example.com' })
      .expect(201);
    expect(reg.body.data.user.emailVerified).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0]![0];
    expect(message.to).toBe('verify-me@example.com');
    expect(message.subject).toMatch(/welcome/i);
    expect(message.html).toContain('verify-email?token=');
    const token = tokenFrom(message.text);

    // The token is never exposed through the API.
    const raw = await UserModel.findOne({ email: 'verify-me@example.com' }).lean();
    expect(JSON.stringify(reg.body)).not.toContain(token);
    expect(raw).not.toHaveProperty('emailVerification');

    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);
    const me = await request(app)
      .get('/api/v1/auth/me')
      .set(bearer(reg.body.data.accessToken))
      .expect(200);
    expect(me.body.data.emailVerified).toBe(true);
    expect(await AuditLogModel.countDocuments({ action: 'auth.email_verified' })).toBe(1);

    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(400);
    await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: 'x'.repeat(43) })
      .expect(400);
    send.mockRestore();
  });

  it('still creates the account when the email cannot be sent', async () => {
    const send = vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('SMTP down'));
    await request(app)
      .post('/api/v1/auth/register')
      .send({ ...registration, email: 'smtp-down@example.com' })
      .expect(201);
    send.mockRestore();
  });

  it('resends a new link (old one stops working) and refuses once verified', async () => {
    const send = vi.spyOn(mailer, 'send');
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Client-Type', 'mobile')
      .send({ ...registration, email: 'resend@example.com' })
      .expect(201);
    const first = tokenFrom(send.mock.calls[0]![0].text);
    const auth = bearer(reg.body.data.accessToken);

    await request(app).post('/api/v1/auth/resend-verification').expect(401);
    const resent = await request(app)
      .post('/api/v1/auth/resend-verification')
      .set(auth)
      .expect(202);
    expect(resent.body.data).toBeNull(); // the link is only echoed in local development
    const second = tokenFrom(send.mock.calls[1]![0].text);
    expect(second).not.toBe(first);

    await request(app).post('/api/v1/auth/verify-email').send({ token: first }).expect(400);
    await request(app).post('/api/v1/auth/verify-email').send({ token: second }).expect(200);
    await request(app).post('/api/v1/auth/resend-verification').set(auth).expect(400);
    send.mockRestore();
  });
});

describe('rate limiting', () => {
  it('throttles credential endpoints', async () => {
    const limited = buildApp({ rateLimit: { authMax: 3 } });
    const attempt = () =>
      request(limited)
        .post('/api/v1/auth/login')
        .send({ email: 'x@example.com', password: 'whatever1A' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);
    const res = await attempt();
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});
