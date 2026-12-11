import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { EnvValidationError, loadEnv } from '../src/config/env.js';
import { QuestionModel } from '../src/modules/question-bank/question.models.js';
import { RoleModel } from '../src/modules/roles/role.model.js';
import { ALL_PERMISSIONS } from '../src/modules/roles/permissions.constants.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { buildApp, createUser, defaultOrgId, useTestDatabase } from './helpers.js';

useTestDatabase();
const app = buildApp();

describe('HTTP platform behaviour', () => {
  it('serves health probes', async () => {
    const live = await request(app).get('/health');
    expect(live.status).toBe(200);
    expect(live.body).toMatchObject({ success: true, data: { status: 'ok' } });
    const ready = await request(app).get('/health/ready');
    expect(ready.body.data).toEqual({ status: 'ready', database: 'up' });
  });

  it('returns the standard error envelope for unknown routes, with a request id', async () => {
    const res = await request(app).get('/api/v1/nope').set('X-Request-Id', 'trace-abc-12345');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      message: 'Route GET /api/v1/nope not found',
      error: { code: 'NOT_FOUND', requestId: 'trace-abc-12345' },
    });
    expect(res.headers['x-request-id']).toBe('trace-abc-12345');
  });

  it('handles malformed and oversized JSON bodies', async () => {
    const bad = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('BAD_REQUEST');

    const big = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.co', password: 'x'.repeat(2 * 1024 * 1024) });
    expect(big.status).toBe(413);
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('only grants CORS to allow-listed origins', async () => {
    const allowed = await request(app).get('/health').set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const denied = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('publishes an OpenAPI 3.1 document covering every route', async () => {
    const res = await request(app).get('/api/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/auth/login',
        '/api/v1/auth/refresh',
        '/api/v1/users/{id}',
        '/api/v1/roles/{key}',
        '/api/v1/organizations',
        '/api/v1/audit-logs',
        '/api/v1/documents/{id}/chunks',
        '/api/v1/tutor/conversations/{id}/messages',
        '/api/v1/mock-exams/manage/{id}/analytics',
        '/api/v1/subscriptions/checkout',
        '/api/v1/webhooks/payments/razorpay',
      ]),
    );
    const operations = Object.values(res.body.paths as Record<string, object>).reduce((n, ops) => n + Object.keys(ops).length, 0);
    expect(operations).toBeGreaterThan(150);
    const ui = await request(app).get('/api/docs/');
    expect(ui.status).toBe(200);
    expect(ui.text).toContain('swagger-ui');
  });
});

describe('environment validation', () => {
  const valid = {
    MONGODB_URI: 'mongodb://localhost:27017/x',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
  };

  it('accepts a minimal valid configuration and applies defaults', () => {
    const cfg = loadEnv(valid);
    expect(cfg.PORT).toBe(4000);
    expect(cfg.COOKIE_SECURE).toBe(false);
    expect(cfg.CORS_ORIGINS).toEqual(['http://localhost:3000', 'http://localhost:3001']);
  });

  it('reports every problem with a helpful message', () => {
    try {
      loadEnv({ JWT_ACCESS_SECRET: 'short', JWT_REFRESH_SECRET: '' });
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(EnvValidationError);
      const msg = (err as Error).message;
      expect(msg).toContain('MONGODB_URI is required');
      expect(msg).toContain('JWT_ACCESS_SECRET must be at least 32 characters');
      expect(msg).toContain('JWT_REFRESH_SECRET is required');
    }
  });

  it('rejects identical secrets and unsafe production settings', () => {
    expect(() => loadEnv({ ...valid, JWT_REFRESH_SECRET: valid.JWT_ACCESS_SECRET })).toThrow(/must differ/);
    expect(() => loadEnv({ ...valid, NODE_ENV: 'production' })).toThrow(/MAIL_TRANSPORT=log is not allowed/);
    const prod = loadEnv({ ...valid, NODE_ENV: 'production', MAIL_TRANSPORT: 'smtp', SMTP_HOST: 'smtp.example.com' });
    expect(prod.COOKIE_SECURE).toBe(true);
    expect(prod.API_DOCS_ENABLED).toBe(false);
  });
});

describe('database layer', () => {
  it('registers all models and builds their indexes', async () => {
    const names = Object.keys(mongoose.models).sort();
    expect(names).toEqual(
      [
        'AIUsageLog', 'AuditLog', 'Chapter', 'Conversation', 'Course', 'Document',
        'DocumentChunkMetadata', 'ExamAttempt', 'ExamCategory', 'Examination', 'Flashcard',
        'FlashcardReview', 'Message', 'MockExam', 'Notification', 'Organization', 'Payment',
        'Permission', 'Question', 'QuestionBank', 'Quiz', 'QuizAttempt', 'RefreshToken', 'Role',
        'StudyMaterial', 'StudyPlan', 'StudySession', 'Subject', 'Subscription', 'User',
        'UserProgress', 'VectorChunk', 'UsageCounter', 'DeviceToken', 'TopicStat',
      ].sort(),
    );
    const userIndexes = await UserModel.collection.indexes();
    expect(userIndexes.find((i) => i.key.email === 1)?.unique).toBe(true);
  });

  it('bootstraps system roles; super_admin always holds every permission', async () => {
    const roles = await RoleModel.find().lean();
    expect(roles.map((r) => r.key).sort()).toEqual(['admin', 'instructor', 'student', 'super_admin']);
    const superAdmin = roles.find((r) => r.key === 'super_admin');
    expect(superAdmin?.permissions.sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it('rejects structurally invalid questions', async () => {
    const base = {
      stem: 'What is 2 + 2?',
      organization: await defaultOrgId(),
      createdBy: (await createUser())._id,
    };
    const unknownKey = new QuestionModel({
      ...base,
      type: 'mcq_single',
      options: [{ key: 'A', text: '3' }, { key: 'B', text: '4' }],
      correctOptionKeys: ['C'],
    });
    await expect(unknownKey.validate()).rejects.toThrow(/reference existing options/);

    const twoCorrect = new QuestionModel({
      ...base,
      type: 'mcq_single',
      options: [{ key: 'A', text: '4' }, { key: 'B', text: 'four' }],
      correctOptionKeys: ['A', 'B'],
    });
    await expect(twoCorrect.validate()).rejects.toThrow(/exactly one correct answer/);

    const ok = new QuestionModel({
      ...base,
      type: 'mcq_multiple',
      options: [{ key: 'A', text: '4' }, { key: 'B', text: 'four' }, { key: 'C', text: '5' }],
      correctOptionKeys: ['A', 'B'],
    });
    await expect(ok.validate()).resolves.toBeUndefined();
  });

  it('hides soft-deleted documents unless explicitly requested', async () => {
    const user = await createUser();
    await UserModel.updateOne({ _id: user._id }, { $set: { deletedAt: new Date() } });
    expect(await UserModel.findById(user._id)).toBeNull();
    expect(await UserModel.countDocuments({ _id: user._id })).toBe(0);
    expect(await UserModel.findById(user._id).setOptions({ withDeleted: true })).not.toBeNull();
  });
});
