import { createHmac } from 'node:crypto';
import type * as EnvModule from '../src/config/env.js';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentModel, SubscriptionModel } from '../src/modules/subscriptions/subscription.models.js';
import { bearer, buildApp, createAndLogin, useTestDatabase } from './helpers.js';

const { KEY_SECRET, WEBHOOK_SECRET } = vi.hoisted(() => ({
  KEY_SECRET: 'rzp_test_secret_value',
  WEBHOOK_SECRET: 'rzp_webhook_secret_value',
}));

vi.mock('../src/config/env.js', async (importOriginal) => {
  const actual = await importOriginal<typeof EnvModule>();
  return {
    ...actual,
    env: Object.freeze({
      ...actual.env,
      PAYMENT_PROVIDER: 'razorpay',
      RAZORPAY_KEY_ID: 'rzp_test_key',
      RAZORPAY_KEY_SECRET: KEY_SECRET,
      RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    }),
  };
});

useTestDatabase();
const app = buildApp();
let student: Awaited<ReturnType<typeof createAndLogin>>;
let orderSeq = 0;

beforeAll(() => {
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    if (String(url) === 'https://api.razorpay.com/v1/orders') {
      orderSeq++;
      return new Response(JSON.stringify({ id: `order_${orderSeq}` }), { status: 200 });
    }
    return realFetch(url, init);
  });
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(async () => {
  student = await createAndLogin(app, { role: 'student' });
});

const checkout = async () => {
  const res = await request(app).post('/api/v1/subscriptions/checkout').set(bearer(student.accessToken)).send({ plan: 'pro' });
  expect(res.status).toBe(201);
  return res.body.data as { paymentId: string; order: { id: string; keyId: string } };
};
const sign = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');

describe('Razorpay payments', () => {
  it('creates an order and activates the plan on a valid signature', async () => {
    const co = await checkout();
    expect(co.order.keyId).toBe('rzp_test_key');

    const bad = await request(app).post('/api/v1/subscriptions/confirm').set(bearer(student.accessToken)).send({
      paymentId: co.paymentId,
      razorpayOrderId: co.order.id,
      razorpayPaymentId: 'pay_1',
      razorpaySignature: 'f'.repeat(64),
    });
    expect(bad.status).toBe(400);
    expect((await PaymentModel.findById(co.paymentId))?.status).toBe('failed');

    const co2 = await checkout();
    const ok = await request(app).post('/api/v1/subscriptions/confirm').set(bearer(student.accessToken)).send({
      paymentId: co2.paymentId,
      razorpayOrderId: co2.order.id,
      razorpayPaymentId: 'pay_2',
      razorpaySignature: sign(KEY_SECRET, `${co2.order.id}|pay_2`),
    });
    expect(ok.status).toBe(200);
    expect(await SubscriptionModel.countDocuments({ user: student.userId, plan: 'pro', status: 'active' })).toBe(1);
  });

  it('verifies webhook signatures and processes captures exactly once', async () => {
    const co = await checkout();
    const body = Buffer.from(
      JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_9', order_id: co.order.id, method: 'upi' } } } }),
    );
    const post = (sig: string) =>
      request(app).post('/api/v1/webhooks/payments/razorpay').set('content-type', 'application/json').set('x-razorpay-signature', sig).send(body.toString('utf8'));

    expect((await post('0'.repeat(64))).status).toBe(401);
    expect((await post(sign(WEBHOOK_SECRET, body))).status).toBe(200);
    expect((await post(sign(WEBHOOK_SECRET, body))).status).toBe(200);

    const payment = await PaymentModel.findById(co.paymentId).lean();
    expect(payment).toMatchObject({ status: 'succeeded', providerPaymentId: 'pay_9', method: 'upi' });
    expect(await SubscriptionModel.countDocuments({ user: student.userId, plan: 'pro' })).toBe(1);
  });
});
