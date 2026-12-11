import { Schema, Types, model } from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { logger } from '../../core/logger.js';
import { mailer } from '../../core/mailer.js';
import { toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { orgScope, toObjectId } from '../../core/tenancy.js';
import { enqueue, registerProcessor } from '../../infra/queue.js';
import { UserModel } from '../users/user.model.js';
import { NotificationModel } from './notification.model.js';

/** Expo push tokens registered by the mobile app. */
const deviceTokenSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    token: { type: String, required: true, maxlength: 200 },
    platform: { type: String, enum: ['ios', 'android', 'web'], required: true },
    lastSeenAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true },
);
deviceTokenSchema.index({ token: 1 }, { unique: true });
deviceTokenSchema.index({ user: 1 });
export const DeviceTokenModel = model('DeviceToken', deviceTokenSchema);

export type NotificationType =
  | 'document_processed'
  | 'document_failed'
  | 'quiz_ready'
  | 'exam_result'
  | 'flashcard_reminder'
  | 'study_session_reminder'
  | 'announcement'
  | 'subscription'
  | 'system';

export interface NotifyInput {
  user: Types.ObjectId | string;
  organization: Types.ObjectId | string;
  type: NotificationType;
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  channels?: ('in_app' | 'push' | 'email')[];
}

/**
 * Creates an in-app notification and schedules push/email delivery. Never throws: a failed
 * notification must not fail the action that produced it.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const channels = input.channels ?? ['in_app', 'push'];
    const n = await NotificationModel.create({ ...input, channels });
    if (channels.some((c) => c !== 'in_app')) {
      await enqueue('notification.deliver', { notificationId: String(n._id) }, { attempts: 3 });
    }
  } catch (err) {
    logger.error({ err, type: input.type }, 'Failed to create notification');
  }
}

async function sendExpoPush(tokens: string[], title: string, body: string, data: unknown) {
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
    },
    body: JSON.stringify(tokens.map((to) => ({ to, title, body, data, sound: 'default' }))),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Expo push failed with ${res.status}`);
  const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
  // Remove tokens Expo reports as no longer registered.
  const dead = (json.data ?? [])
    .map((r, i) => (r.details?.error === 'DeviceNotRegistered' ? tokens[i] : null))
    .filter((t): t is string => Boolean(t));
  if (dead.length) await DeviceTokenModel.deleteMany({ token: { $in: dead } });
}

registerProcessor('notification.deliver', async ({ notificationId }) => {
  const n = await NotificationModel.findById(notificationId);
  if (!n || n.deliveredAt) return;
  const channels = n.channels ?? [];
  if (channels.includes('push') && env.NODE_ENV !== 'test') {
    const tokens = await DeviceTokenModel.find({ user: n.user }, { token: 1 }).lean();
    if (tokens.length) await sendExpoPush(tokens.map((t) => t.token), n.title, n.body ?? '', n.data);
  }
  if (channels.includes('email')) {
    const user = await UserModel.findById(n.user, { email: 1, name: 1 }).lean();
    if (user) {
      await mailer.send({
        to: user.email,
        subject: n.title,
        text: `Hi ${user.name},\n\n${n.body ?? ''}\n\n${env.APP_WEB_URL}`,
      });
    }
  }
  n.deliveredAt = new Date();
  await n.save();
});

// ---------------------------------------------------------------- API

export async function listNotifications(auth: AuthContext, query: { page: number; limit: number; unread?: boolean }) {
  const filter: Record<string, unknown> = { user: auth.userId };
  if (query.unread) filter.readAt = null;
  const [items, total, unread] = await Promise.all([
    NotificationModel.find(filter, { __v: 0 }).sort({ createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    NotificationModel.countDocuments(filter),
    NotificationModel.countDocuments({ user: auth.userId, readAt: null }),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total), unread };
}

export async function markRead(auth: AuthContext, id: string) {
  const n = await NotificationModel.findOneAndUpdate(
    { _id: toObjectId(id, 'Notification'), user: auth.userId },
    { $set: { readAt: new Date() } },
    { new: true },
  ).lean();
  if (!n) throw AppError.notFound('Notification');
  return n;
}

export async function markAllRead(auth: AuthContext) {
  const res = await NotificationModel.updateMany({ user: auth.userId, readAt: null }, { readAt: new Date() });
  return { updated: res.modifiedCount };
}

export async function deleteNotification(auth: AuthContext, id: string) {
  const res = await NotificationModel.deleteOne({ _id: toObjectId(id, 'Notification'), user: auth.userId });
  if (res.deletedCount === 0) throw AppError.notFound('Notification');
}

export async function registerDevice(auth: AuthContext, token: string, platform: 'ios' | 'android' | 'web') {
  // A token moves to whoever registered it last (shared/reset devices).
  await DeviceTokenModel.updateOne(
    { token },
    { $set: { user: auth.userId, platform, lastSeenAt: new Date() } },
    { upsert: true },
  );
}

export async function unregisterDevice(auth: AuthContext, token: string) {
  await DeviceTokenModel.deleteOne({ token, user: auth.userId });
}

/** Staff announcement to students (and optionally staff) of an organization. */
export async function sendAnnouncement(
  auth: AuthContext,
  input: { title: string; body: string; roles?: string[]; organization?: string; email?: boolean },
) {
  const scope = orgScope(auth);
  const organization = scope.organization ?? (input.organization ? new Types.ObjectId(input.organization) : null);
  const filter: Record<string, unknown> = { status: 'active', role: { $in: input.roles ?? ['student'] } };
  if (organization) filter.organization = organization;
  const users = await UserModel.find(filter, { _id: 1, organization: 1 }).limit(50_000).lean();
  const channels: ('in_app' | 'push' | 'email')[] = input.email ? ['in_app', 'push', 'email'] : ['in_app', 'push'];
  const docs = await NotificationModel.insertMany(
    users.map((u) => ({
      user: u._id,
      organization: u.organization,
      type: 'announcement',
      title: input.title,
      body: input.body,
      channels,
    })),
  );
  for (const d of docs) await enqueue('notification.deliver', { notificationId: String(d._id) });
  return { recipients: docs.length };
}
