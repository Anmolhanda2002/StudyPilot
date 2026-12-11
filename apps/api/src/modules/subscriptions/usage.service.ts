import { Schema, model, type Types } from 'mongoose';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { DocumentModel } from '../documents/document.models.js';
import { PLAN_DEFINITIONS, type PlanLimits } from './plans.js';
import { SubscriptionModel } from './subscription.models.js';

/** One row per (user, UTC day): user-facing AI requests. Rows expire after 90 days. */
const usageCounterSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    aiRequests: { type: Number, default: 0, min: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false, versionKey: false },
);
usageCounterSchema.index({ user: 1, day: 1 }, { unique: true });
usageCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const UsageCounterModel = model('UsageCounter', usageCounterSchema);

const today = () => new Date().toISOString().slice(0, 10);

export interface EffectivePlan {
  plan: string;
  status: string;
  limits: PlanLimits;
  currentPeriodEnd: Date | null;
}

/**
 * The limits that apply to a user right now. Staff accounts get institution limits; students
 * without a live subscription (or whose paid period ended) fall back to the free plan.
 */
export async function getEffectivePlan(auth: Pick<AuthContext, 'userId' | 'role'>): Promise<EffectivePlan> {
  if (auth.role !== 'student') {
    return { plan: 'institution', status: 'active', limits: PLAN_DEFINITIONS.institution.limits, currentPeriodEnd: null };
  }
  const sub = await SubscriptionModel.findOne({ user: auth.userId, status: { $in: ['active', 'trialing', 'past_due'] } })
    .sort({ createdAt: -1 })
    .lean();
  const expired = sub?.currentPeriodEnd && sub.currentPeriodEnd < new Date();
  if (!sub || expired) {
    return { plan: 'free', status: 'active', limits: PLAN_DEFINITIONS.free.limits, currentPeriodEnd: null };
  }
  return {
    plan: sub.plan,
    status: sub.status,
    limits: { ...PLAN_DEFINITIONS[sub.plan].limits, ...stripNulls(sub.limits) },
    currentPeriodEnd: sub.currentPeriodEnd ?? null,
  };
}

function stripNulls(o: object | null | undefined): Partial<PlanLimits> {
  return Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => typeof v === 'number')) as Partial<PlanLimits>;
}

function limitError(message: string) {
  return new AppError(429, 'RATE_LIMITED', message, { reason: 'PLAN_LIMIT' });
}

/**
 * Atomically consumes one AI request from today's quota. The increment happens only if the
 * counter is still below the limit, so concurrent requests cannot overshoot it.
 */
export async function consumeAiRequest(auth: AuthContext): Promise<void> {
  const { limits } = await getEffectivePlan(auth);
  const day = today();
  const expiresAt = new Date(Date.now() + 90 * 86_400_000);
  try {
    const updated = await UsageCounterModel.findOneAndUpdate(
      { user: auth.userId, day, aiRequests: { $lt: limits.aiRequestsPerDay } },
      { $inc: { aiRequests: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, new: true },
    );
    if (!updated) throw limitError('Daily AI limit reached');
  } catch (err) {
    // Upsert collides with the existing (full) row → duplicate key → the limit is reached.
    if ((err as { code?: number }).code === 11000) {
      throw limitError(`You have used all ${limits.aiRequestsPerDay} AI requests for today. Upgrade for more.`);
    }
    throw err;
  }
}

export async function assertCanUpload(auth: AuthContext, sizeBytes: number): Promise<void> {
  const { limits } = await getEffectivePlan(auth);
  if (sizeBytes > limits.maxDocumentSizeMb * 1024 * 1024) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', `Files on your plan can be at most ${limits.maxDocumentSizeMb} MB`);
  }
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [uploadsThisMonth, storage] = await Promise.all([
    // Deleted uploads still count, so delete-and-reupload cannot bypass the monthly limit.
    DocumentModel.countDocuments({ owner: auth.userId, createdAt: { $gte: monthStart } }).setOptions({ withDeleted: true }),
    DocumentModel.aggregate<{ total: number }>([
      { $match: { owner: auth.userId } },
      { $group: { _id: null, total: { $sum: '$sizeBytes' } } },
    ]),
  ]);
  if (uploadsThisMonth >= limits.documentUploadsPerMonth) {
    throw limitError(`You have reached your plan's ${limits.documentUploadsPerMonth} uploads this month`);
  }
  const used = storage[0]?.total ?? 0;
  if (used + sizeBytes > limits.storageMb * 1024 * 1024) {
    throw limitError(`This upload would exceed your ${limits.storageMb} MB storage limit`);
  }
}

export async function getUsageSummary(auth: AuthContext) {
  const plan = await getEffectivePlan(auth);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [counter, uploads, storage] = await Promise.all([
    UsageCounterModel.findOne({ user: auth.userId, day: today() }).lean(),
    DocumentModel.countDocuments({ owner: auth.userId, createdAt: { $gte: monthStart } }).setOptions({ withDeleted: true }),
    DocumentModel.aggregate<{ total: number }>([
      { $match: { owner: auth.userId as Types.ObjectId } },
      { $group: { _id: null, total: { $sum: '$sizeBytes' } } },
    ]),
  ]);
  return {
    ...plan,
    usage: {
      aiRequestsToday: counter?.aiRequests ?? 0,
      uploadsThisMonth: uploads,
      storageUsedMb: Math.round(((storage[0]?.total ?? 0) / 1024 / 1024) * 10) / 10,
    },
  };
}
