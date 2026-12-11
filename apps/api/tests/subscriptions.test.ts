import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { sendFlashcardReminders, sendStudySessionReminders } from '../src/jobs/reminders.js';
import { FlashcardModel } from '../src/modules/flashcards/flashcard.models.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { StudyPlanModel, StudySessionModel } from '../src/modules/study-planner/study-plan.models.js';
import { toDateOnly } from '../src/modules/study-planner/planner.js';
import { SubscriptionModel } from '../src/modules/subscriptions/subscription.models.js';
import { expireSubscriptions } from '../src/modules/subscriptions/subscriptions.service.js';
import { bearer, buildApp, createAndLogin, createOrg, useTestDatabase, waitForIdle } from './helpers.js';

useTestDatabase();
const app = buildApp();

type Session = Awaited<ReturnType<typeof createAndLogin>>;
let admin: Session;
let owner: Session;
let student: Session;

const call = (method: 'get' | 'post' | 'put', path: string, token: string, body?: object) => {
  const r = request(app)[method](`/api/v1${path}`).set(bearer(token));
  return body ? r.send(body) : r;
};

beforeEach(async () => {
  const org = await createOrg('acme');
  admin = await createAndLogin(app, { role: 'admin', organization: org });
  student = await createAndLogin(app, { role: 'student', organization: org });
  owner = await createAndLogin(app, { role: 'super_admin' });
});

describe('subscriptions', () => {
  it('lists plans and reports the current plan with usage', async () => {
    const plans = await call('get', '/subscriptions/plans', student.accessToken);
    expect(plans.status).toBe(200);
    expect(plans.body.data.map((p: { key: string }) => p.key)).toEqual(['free', 'pro', 'institution']);

    const me = await call('get', '/subscriptions/me', student.accessToken);
    expect(me.status).toBe(200);
    expect(me.body.data).toMatchObject({ plan: 'free', usage: { aiRequestsToday: 0, uploadsThisMonth: 0 }, paymentProvider: 'manual' });

    const staff = await call('get', '/subscriptions/me', admin.accessToken);
    expect(staff.body.data.plan).toBe('institution');
  });

  it('upgrades through the manual checkout, idempotently', async () => {
    const co = await call('post', '/subscriptions/checkout', student.accessToken, { plan: 'pro' });
    expect(co.status).toBe(201);
    expect(co.body.data).toMatchObject({ provider: 'manual', plan: 'pro', amount: 29_900 });

    const ok = await call('post', '/subscriptions/confirm', student.accessToken, { paymentId: co.body.data.paymentId });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({ status: 'succeeded', alreadyProcessed: false });
    const again = await call('post', '/subscriptions/confirm', student.accessToken, { paymentId: co.body.data.paymentId });
    expect(again.body.data.alreadyProcessed).toBe(true);
    expect(await SubscriptionModel.countDocuments({ user: student.userId, plan: 'pro' })).toBe(1);

    const me = await call('get', '/subscriptions/me', student.accessToken);
    expect(me.body.data.plan).toBe('pro');
    expect(me.body.data.limits.aiRequestsPerDay).toBe(500);
    await waitForIdle();
    expect(await NotificationModel.countDocuments({ user: student.userId, type: 'subscription' })).toBe(1);

    const payments = await call('get', '/subscriptions/me/payments', student.accessToken);
    expect(payments.body.data[0]).toMatchObject({ status: 'succeeded', amountMinor: 29_900 });

    const cancel = await call('post', '/subscriptions/cancel', student.accessToken);
    expect(cancel.body.data.cancelAtPeriodEnd).toBe(true);
  });

  it('does not let a user confirm someone else’s payment', async () => {
    const co = await call('post', '/subscriptions/checkout', student.accessToken, { plan: 'pro' });
    const other = await createAndLogin(app, { role: 'student' });
    const res = await call('post', '/subscriptions/confirm', other.accessToken, { paymentId: co.body.data.paymentId });
    expect(res.status).toBe(404);
  });

  it('lets only platform owners assign plans (granting paid features is a platform decision)', async () => {
    for (const s of [student, admin]) {
      const denied = await call('put', `/subscriptions/users/${student.userId}`, s.accessToken, { plan: 'pro' });
      expect(denied.status).toBe(403);
    }
    const res = await call('put', `/subscriptions/users/${student.userId}`, owner.accessToken, { plan: 'pro', periodDays: 7 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ plan: 'pro', status: 'active' });

    const list = await call('get', '/subscriptions?plan=pro', owner.accessToken);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].user.email).toBeDefined();
    const payments = await call('get', '/subscriptions/payments', owner.accessToken);
    expect(payments.status).toBe(200);
  });

  it('expires subscriptions whose period has ended', async () => {
    await call('put', `/subscriptions/users/${student.userId}`, owner.accessToken, { plan: 'pro', periodDays: 1 });
    await SubscriptionModel.updateOne({ user: student.userId, plan: 'pro' }, { $set: { currentPeriodEnd: new Date(Date.now() - 1000) } });
    expect(await expireSubscriptions()).toBe(1);
    const me = await call('get', '/subscriptions/me', student.accessToken);
    expect(me.body.data.plan).toBe('free');
  });

  it('ignores the Razorpay webhook when Razorpay is not configured', async () => {
    const res = await request(app).post('/api/v1/webhooks/payments/razorpay').set('content-type', 'application/json').send('{}');
    expect(res.status).toBe(404);
  });
});

describe('reminders', () => {
  it('sends one study-session reminder per user per day', async () => {
    const plan = await StudyPlanModel.create({
      user: student.userId,
      organization: student.user.organization,
      title: 'Plan',
      examDate: new Date(Date.now() + 30 * 86_400_000),
      startDate: new Date(),
      dailyHours: 2,
      preparationLevel: 'beginner',
    });
    await StudySessionModel.create({
      plan: plan._id,
      user: student.userId,
      date: toDateOnly(new Date()),
      durationMinutes: 45,
      type: 'study',
      title: 'Algebra',
    });
    expect(await sendStudySessionReminders()).toBe(1);
    expect(await sendStudySessionReminders()).toBe(0);
    const n = await NotificationModel.findOne({ user: student.userId, type: 'study_session_reminder' }).lean();
    expect(n?.body).toContain('45 minutes');
  });

  it('reminds only users with at least five due flashcards', async () => {
    const cards = (owner: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ owner, organization: student.user.organization, front: `Q${i}`, back: `A${i}` }));
    await FlashcardModel.insertMany(cards(student.userId, 5));
    await FlashcardModel.insertMany(cards(admin.userId, 2));
    expect(await sendFlashcardReminders(new Date(Date.now() + 1000))).toBe(1);
    expect(await sendFlashcardReminders(new Date(Date.now() + 1000))).toBe(0);
  });
});
