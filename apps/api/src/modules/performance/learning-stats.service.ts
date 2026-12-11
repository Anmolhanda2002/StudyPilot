import type { Types } from 'mongoose';
import { logger } from '../../core/logger.js';
import { UserModel } from '../users/user.model.js';

/** YYYY-MM-DD for `date` in the given IANA timezone (falls back to UTC on a bad zone). */
export function localDay(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function previousDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Records study activity: adds minutes and maintains the daily streak in the user's timezone.
 * Studying twice on the same day keeps the streak; skipping a day resets it to 1.
 * Failures are logged, never surfaced: stats must not break the action that triggered them.
 */
export async function recordStudyActivity(userId: Types.ObjectId, minutes: number, now = new Date()): Promise<void> {
  try {
    const user = await UserModel.findById(userId, { timezone: 1, learningStats: 1 });
    if (!user) return;
    const tz = user.timezone ?? 'Asia/Kolkata';
    const stats = user.learningStats ?? {
      currentStreak: 0,
      longestStreak: 0,
      lastStudyDate: null,
      totalStudyMinutes: 0,
      dailyGoalMinutes: 60,
    };
    const today = localDay(now, tz);
    const last = stats.lastStudyDate ? localDay(stats.lastStudyDate, tz) : null;

    let streak = stats.currentStreak ?? 0;
    if (last !== today) streak = last === previousDay(today) ? streak + 1 : 1;

    user.set('learningStats.currentStreak', streak);
    user.set('learningStats.longestStreak', Math.max(stats.longestStreak ?? 0, streak));
    user.set('learningStats.lastStudyDate', now);
    user.set('learningStats.totalStudyMinutes', (stats.totalStudyMinutes ?? 0) + Math.max(0, Math.round(minutes)));
    await user.save();
  } catch (err) {
    logger.error({ err, userId: String(userId) }, 'Failed to record study activity');
  }
}
