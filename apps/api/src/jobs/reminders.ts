import type { Types } from 'mongoose';
import { FlashcardModel } from '../modules/flashcards/flashcard.models.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { notify } from '../modules/notifications/notifications.service.js';
import { usersWithSessionsOn } from '../modules/study-planner/study-plans.service.js';
import { UserModel } from '../modules/users/user.model.js';

const DEDUPE_MS = 20 * 3_600_000;

/** Users who already received a reminder of this type recently (keeps the hourly task idempotent). */
async function recentlyReminded(type: string, users: Types.ObjectId[]) {
  const rows = await NotificationModel.find(
    { type, user: { $in: users }, createdAt: { $gte: new Date(Date.now() - DEDUPE_MS) } },
    { user: 1 },
  ).lean();
  return new Set(rows.map((r) => String(r.user)));
}

export async function sendStudySessionReminders(now = new Date()): Promise<number> {
  const rows = await usersWithSessionsOn(now);
  if (!rows.length) return 0;
  const skip = await recentlyReminded('study_session_reminder', rows.map((r) => r._id));
  let sent = 0;
  for (const r of rows) {
    if (skip.has(String(r._id))) continue;
    await notify({
      user: r._id,
      organization: r.organization,
      type: 'study_session_reminder',
      title: 'Your study plan for today',
      body: `${r.count} session${r.count === 1 ? '' : 's'} planned (${r.minutes} minutes). Keep your streak going!`,
      data: { route: '/planner' },
      channels: ['in_app', 'push'],
    });
    sent++;
  }
  return sent;
}

export async function sendFlashcardReminders(now = new Date()): Promise<number> {
  const due = await FlashcardModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { 'srs.dueAt': { $lte: now } } },
    { $group: { _id: '$owner', count: { $sum: 1 } } },
    { $match: { count: { $gte: 5 } } },
    { $limit: 5000 },
  ]);
  if (!due.length) return 0;
  const users = await UserModel.find({ _id: { $in: due.map((d) => d._id) }, status: 'active' }, { organization: 1 }).lean();
  const org = new Map(users.map((u) => [String(u._id), u.organization]));
  const skip = await recentlyReminded('flashcard_reminder', due.map((d) => d._id));
  let sent = 0;
  for (const d of due) {
    const organization = org.get(String(d._id));
    if (!organization || skip.has(String(d._id))) continue;
    await notify({
      user: d._id,
      organization,
      type: 'flashcard_reminder',
      title: 'Flashcards are due',
      body: `${d.count} cards are ready for review. A few minutes now keeps them in long-term memory.`,
      data: { route: '/flashcards/review' },
      channels: ['in_app', 'push'],
    });
    sent++;
  }
  return sent;
}
