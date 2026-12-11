import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { logger } from '../../core/logger.js';
import { paginationQuerySchema, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, orgScope, toObjectId } from '../../core/tenancy.js';
import { objectIdSchema } from '../../core/validators.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { notify } from '../notifications/notifications.service.js';
import { UserModel } from '../users/user.model.js';
import { PLAN_DEFINITIONS, type PlanKey } from './plans.js';
import { PaymentModel, SubscriptionModel } from './subscription.models.js';
import { getUsageSummary } from './usage.service.js';

export const checkoutSchema = z.object({ plan: z.enum(['pro']) });
export const confirmSchema = z.object({
  paymentId: objectIdSchema,
  razorpayOrderId: z.string().max(100).optional(),
  razorpayPaymentId: z.string().max(100).optional(),
  razorpaySignature: z.string().max(200).optional(),
});
export const assignPlanSchema = z.object({
  plan: z.enum(['free', 'pro', 'institution']),
  periodDays: z.number().int().min(1).max(3650).optional(),
});
export const listSubscriptionsQuerySchema = paginationQuerySchema.extend({
  plan: z.enum(['free', 'pro', 'institution']).optional(),
  status: z.enum(['trialing', 'active', 'past_due', 'cancelled', 'expired']).optional(),
});

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function listPlans() {
  return Object.values(PLAN_DEFINITIONS).map((p) => ({
    key: p.key,
    name: p.name,
    description: p.description,
    priceMinor: p.priceMinor,
    currency: p.currency,
    periodDays: p.periodDays,
    limits: p.limits,
    features: p.features,
    selfServe: p.selfServe,
  }));
}

export async function getMySubscription(auth: AuthContext) {
  const [summary, sub] = await Promise.all([
    getUsageSummary(auth),
    SubscriptionModel.findOne({ user: auth.userId }).sort({ createdAt: -1 }).lean(),
  ]);
  return { ...summary, subscription: sub, paymentProvider: env.PAYMENT_PROVIDER };
}

/**
 * Activates a plan for a user. Ends any previous live subscription, copies the plan's limits
 * onto the new one (so later price/limit changes don't alter a paid period) and notifies.
 */
export async function activatePlan(
  userId: Types.ObjectId,
  organization: Types.ObjectId,
  plan: PlanKey,
  opts: { periodDays?: number; provider?: 'manual' | 'razorpay'; providerSubscriptionId?: string | null } = {},
) {
  const def = PLAN_DEFINITIONS[plan];
  const now = new Date();
  const days = opts.periodDays ?? def.periodDays;
  await SubscriptionModel.updateMany(
    { user: userId, status: { $in: ['active', 'trialing', 'past_due'] } },
    { $set: { status: 'cancelled', cancelAtPeriodEnd: false } },
  );
  const sub = await SubscriptionModel.create({
    user: userId,
    organization,
    plan,
    status: 'active',
    currentPeriodStart: now,
    currentPeriodEnd: days > 0 ? new Date(now.getTime() + days * 86_400_000) : null,
    provider: opts.provider ?? 'manual',
    providerSubscriptionId: opts.providerSubscriptionId ?? null,
    limits: def.limits,
  });
  await notify({
    user: userId,
    organization,
    type: 'subscription',
    title: `${def.name} plan activated`,
    body: sub.currentPeriodEnd ? `Your ${def.name} plan is active until ${sub.currentPeriodEnd.toISOString().slice(0, 10)}.` : `You are on the ${def.name} plan.`,
    data: { route: '/subscription' },
    channels: ['in_app', 'push', 'email'],
  });
  return sub;
}

// ------------------------------------------------------------------ checkout
async function createRazorpayOrder(amountMinor: number, currency: string, receipt: string) {
  const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
    body: JSON.stringify({ amount: amountMinor, currency, receipt }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    logger.error({ status: res.status }, 'Razorpay order creation failed');
    throw AppError.unavailable('The payment provider is unavailable. Please try again.');
  }
  return (await res.json()) as { id: string };
}

export async function checkout(auth: AuthContext, plan: 'pro') {
  if (auth.role !== 'student') throw AppError.badRequest('Staff accounts are covered by their institution');
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  if (env.PAYMENT_PROVIDER === 'manual' && env.NODE_ENV === 'production') {
    throw AppError.unavailable('Online payments are not enabled. Contact support to upgrade.');
  }
  const def = PLAN_DEFINITIONS[plan];
  const payment = await PaymentModel.create({
    user: auth.userId,
    organization: auth.organizationId,
    amountMinor: def.priceMinor,
    currency: def.currency,
    status: 'created',
    provider: env.PAYMENT_PROVIDER,
  });
  if (env.PAYMENT_PROVIDER === 'razorpay') {
    const order = await createRazorpayOrder(def.priceMinor, def.currency, String(payment._id));
    payment.providerOrderId = order.id;
    payment.status = 'pending';
    await payment.save();
    return {
      provider: 'razorpay',
      paymentId: payment._id,
      order: { id: order.id, amount: def.priceMinor, currency: def.currency, keyId: env.RAZORPAY_KEY_ID },
      plan: def.key,
    };
  }
  // Development "manual" provider: no money moves; confirming simulates a successful payment.
  return { provider: 'manual', paymentId: payment._id, plan: def.key, amount: def.priceMinor, currency: def.currency };
}

async function markPaid(paymentId: Types.ObjectId, providerPaymentId: string | null, plan: PlanKey) {
  // Atomic transition so a client confirmation racing a webhook activates the plan only once.
  const payment = await PaymentModel.findOneAndUpdate(
    { _id: paymentId, status: { $in: ['created', 'pending'] } },
    { $set: { status: 'succeeded', paidAt: new Date(), providerPaymentId } },
    { new: true },
  );
  if (!payment) return PaymentModel.findById(paymentId).lean();
  const sub = await activatePlan(payment.user, payment.organization, plan, {
    provider: payment.provider === 'razorpay' ? 'razorpay' : 'manual',
    providerSubscriptionId: providerPaymentId,
  });
  payment.subscription = sub._id;
  await payment.save();
  return payment.toObject();
}

export async function confirmPayment(auth: AuthContext, input: z.infer<typeof confirmSchema>) {
  const payment = await PaymentModel.findOne({ _id: toObjectId(input.paymentId, 'Payment'), user: auth.userId });
  if (!payment) throw AppError.notFound('Payment');
  if (payment.status === 'succeeded') return { status: 'succeeded', alreadyProcessed: true };
  const plan: PlanKey = 'pro';

  if (payment.provider === 'razorpay') {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = input;
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || razorpayOrderId !== payment.providerOrderId) {
      throw AppError.badRequest('Missing or mismatched payment details');
    }
    const expected = createHmac('sha256', env.RAZORPAY_KEY_SECRET!).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
    if (!safeEqual(expected, razorpaySignature)) {
      payment.status = 'failed';
      payment.failureReason = 'Signature verification failed';
      await payment.save();
      await recordAudit({ action: 'payments.verify', status: 'failure', resourceType: 'Payment', resourceId: payment._id, metadata: { reason: 'bad_signature' } });
      throw AppError.badRequest('Payment verification failed');
    }
    await markPaid(payment._id, razorpayPaymentId, plan);
  } else {
    if (env.NODE_ENV === 'production') throw AppError.unavailable('Online payments are not enabled');
    await markPaid(payment._id, `manual_${String(payment._id)}`, plan);
  }
  await recordAudit({ action: 'payments.succeeded', resourceType: 'Payment', resourceId: payment._id, actor: { id: auth.userId } });
  return { status: 'succeeded', alreadyProcessed: false };
}

/** Razorpay webhook (signature over the raw body). Idempotent. */
export async function handleRazorpayWebhook(rawBody: Buffer, signature: string | undefined) {
  if (env.PAYMENT_PROVIDER !== 'razorpay' || !env.RAZORPAY_WEBHOOK_SECRET) throw AppError.notFound('Route');
  const expected = createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
  if (!signature || !safeEqual(expected, signature)) throw AppError.unauthorized('Invalid webhook signature');
  const event = JSON.parse(rawBody.toString('utf8')) as {
    event: string;
    payload?: { payment?: { entity?: { id: string; order_id: string; method?: string; error_description?: string } } };
  };
  const entity = event.payload?.payment?.entity;
  if (!entity?.order_id) return { ignored: true };
  const payment = await PaymentModel.findOne({ provider: 'razorpay', providerOrderId: entity.order_id });
  if (!payment) return { ignored: true };
  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    if (entity.method) payment.method = entity.method;
    await payment.save();
    await markPaid(payment._id, entity.id, 'pro');
  } else if (event.event === 'payment.failed' && payment.status !== 'succeeded') {
    payment.status = 'failed';
    payment.failureReason = entity.error_description?.slice(0, 500) ?? 'Payment failed';
    await payment.save();
  }
  return { processed: true };
}

export async function cancelSubscription(auth: AuthContext) {
  const sub = await SubscriptionModel.findOne({ user: auth.userId, status: 'active', plan: { $ne: 'free' } });
  if (!sub) throw AppError.notFound('Active paid subscription');
  sub.cancelAtPeriodEnd = true;
  await sub.save();
  return sub.toObject({ versionKey: false });
}

export async function myPayments(auth: AuthContext) {
  return PaymentModel.find({ user: auth.userId }, { __v: 0 }).sort({ createdAt: -1 }).limit(50).lean();
}

// ------------------------------------------------------------------ administration
export async function assignPlan(auth: AuthContext, userId: string, input: z.infer<typeof assignPlanSchema>) {
  const user = await UserModel.findOne({ _id: toObjectId(userId, 'User'), ...orgScope(auth) }, { organization: 1, role: 1 });
  if (!user) throw AppError.notFound('User');
  const sub = await activatePlan(user._id, user.organization, input.plan, {
    ...(input.periodDays ? { periodDays: input.periodDays } : {}),
    provider: 'manual',
  });
  return sub.toObject({ versionKey: false });
}

export async function listSubscriptions(auth: AuthContext, query: z.infer<typeof listSubscriptionsQuerySchema>) {
  const filter: Record<string, unknown> = isPlatformScope(auth) ? {} : { organization: auth.organizationId };
  if (query.plan) filter.plan = query.plan;
  if (query.status) filter.status = query.status;
  const [items, total] = await Promise.all([
    SubscriptionModel.find(filter, { __v: 0 }).populate('user', 'name email').sort({ createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    SubscriptionModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function listPayments(auth: AuthContext, query: { page: number; limit: number }) {
  const filter: Record<string, unknown> = isPlatformScope(auth) ? {} : { organization: auth.organizationId };
  const [items, total, revenue] = await Promise.all([
    PaymentModel.find(filter, { __v: 0 }).populate('user', 'name email').sort({ createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    PaymentModel.countDocuments(filter),
    PaymentModel.aggregate<{ _id: string; total: number }>([
      { $match: { ...filter, status: 'succeeded' } },
      { $group: { _id: '$currency', total: { $sum: '$amountMinor' } } },
    ]),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total), revenue };
}

/** Scheduler: expire ended periods and honour cancel-at-period-end. */
export async function expireSubscriptions(): Promise<number> {
  const res = await SubscriptionModel.updateMany(
    { status: { $in: ['active', 'trialing', 'past_due'] }, currentPeriodEnd: { $ne: null, $lt: new Date() } },
    { $set: { status: 'expired' } },
  );
  return res.modifiedCount;
}
