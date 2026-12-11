/**
 * Deterministic study-plan scheduler. LLMs are poor at producing hundreds of consistent dated
 * entries, so the calendar is computed here and the AI only explains the plan.
 *
 *  - Study days: dates from start to the day before the exam on the preferred weekdays.
 *  - Allocation: smooth weighted round-robin across subjects (high 3, medium 2, low 1); weak
 *    topics get an extra weight so they come up more often.
 *  - Spaced revision: every 4th study day starts with a revision block of earlier material.
 *  - Practice tests: every 7th study day ends with a timed practice test.
 *  - Final phase: the last ~15% of days are revision and mock tests only.
 */

export interface PlannerSubject {
  name: string;
  subject: string | null;
  priority: 'low' | 'medium' | 'high';
  /** Chapters or topics to cover in order; falls back to the subject name. */
  items: { title: string; chapter: string | null }[];
}

export interface PlannerInput {
  startDate: Date;
  examDate: Date;
  dailyMinutes: number;
  preferredDays: number[];
  level: 'beginner' | 'intermediate' | 'advanced';
  subjects: PlannerSubject[];
  weakTopics: string[];
}

export interface PlannedSession {
  date: Date;
  durationMinutes: number;
  type: 'study' | 'revision' | 'practice_test';
  title: string;
  subject: string | null;
  chapter: string | null;
  topic: string | null;
}

const WEIGHT = { low: 1, medium: 2, high: 3 } as const;
const DAY = 86_400_000;
export const MAX_PLAN_DAYS = 366;

export function toDateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function studyDays(start: Date, exam: Date, preferred: number[]): Date[] {
  const days: Date[] = [];
  const allowed = new Set(preferred.length ? preferred : [0, 1, 2, 3, 4, 5, 6]);
  for (let t = toDateOnly(start).getTime(); t < toDateOnly(exam).getTime() && days.length < MAX_PLAN_DAYS; t += DAY) {
    const d = new Date(t);
    if (allowed.has(d.getUTCDay())) days.push(d);
  }
  return days;
}

export function buildPlan(input: PlannerInput): PlannedSession[] {
  const days = studyDays(input.startDate, input.examDate, input.preferredDays);
  if (days.length === 0 || input.subjects.length === 0) return [];
  const blockLen = input.level === 'beginner' ? 45 : 60;
  const finalPhase = days.length >= 10 ? Math.max(3, Math.round(days.length * 0.15)) : 0;

  type Track = PlannerSubject & { weight: number; current: number; pointer: number; passes: number };
  const tracks: Track[] = input.subjects.map((s) => ({
    ...s,
    items: s.items.length ? s.items : [{ title: s.name, chapter: null }],
    weight: WEIGHT[s.priority],
    current: 0,
    pointer: 0,
    passes: 0,
  }));
  const weak = input.weakTopics.map((t) => ({ name: t, weight: 2, current: 0 }));

  // Smooth weighted round-robin (as used by nginx): deterministic and evenly interleaved.
  const pick = <T extends { weight: number; current: number }>(items: T[]): T => {
    const total = items.reduce((s, x) => s + x.weight, 0);
    let best = items[0]!;
    for (const x of items) {
      x.current += x.weight;
      if (x.current > best.current) best = x;
    }
    best.current -= total;
    return best;
  };

  const covered: { title: string; subject: string | null; chapter: string | null }[] = [];
  const sessions: PlannedSession[] = [];

  days.forEach((date, dayIndex) => {
    let remaining = input.dailyMinutes;
    const inFinal = dayIndex >= days.length - finalPhase;
    const studyDayNo = dayIndex + 1;
    const push = (s: Omit<PlannedSession, 'date' | 'durationMinutes'>, minutes: number) => {
      const d = Math.max(5, Math.min(minutes, remaining));
      if (remaining < 15) return;
      sessions.push({ ...s, date, durationMinutes: d });
      remaining -= d;
    };

    if (inFinal) {
      // Final phase: a mock test every other day, the rest revision across all subjects.
      if ((days.length - dayIndex) % 2 === 1) push({ type: 'practice_test', title: 'Full-length mock test', subject: null, chapter: null, topic: null }, 120);
      while (remaining >= 15) {
        const t = pick(tracks);
        push({ type: 'revision', title: `Revise: ${t.name}`, subject: t.subject, chapter: null, topic: null }, blockLen);
      }
      return;
    }

    if (studyDayNo % 4 === 0 && covered.length) {
      const item = covered[(studyDayNo / 4 - 1) % covered.length]!;
      push({ type: 'revision', title: `Revise: ${item.title}`, subject: item.subject, chapter: item.chapter, topic: null }, 30);
    }
    const reserveTest = studyDayNo % 7 === 0 ? Math.min(60, remaining) : 0;
    remaining -= reserveTest;

    let blocks = 0;
    while (remaining >= 15) {
      if (weak.length && blocks > 0 && blocks % 3 === 2) {
        const w = pick(weak);
        push({ type: 'revision', title: `Weak topic: ${w.name}`, subject: null, chapter: null, topic: w.name }, Math.min(blockLen, 40));
      } else {
        const t = pick(tracks);
        const item = t.items[t.pointer]!;
        const secondPass = t.passes > 0;
        push(
          {
            type: secondPass ? 'revision' : 'study',
            title: `${secondPass ? 'Revise' : 'Study'}: ${t.name}${item.title !== t.name ? ` — ${item.title}` : ''}`,
            subject: t.subject,
            chapter: item.chapter,
            topic: item.title,
          },
          blockLen,
        );
        if (!secondPass) covered.push({ title: item.title, subject: t.subject, chapter: item.chapter });
        t.pointer += 1;
        if (t.pointer >= t.items.length) {
          t.pointer = 0;
          t.passes += 1;
        }
      }
      blocks += 1;
    }
    if (reserveTest) {
      remaining += reserveTest;
      push({ type: 'practice_test', title: 'Weekly practice test', subject: null, chapter: null, topic: null }, reserveTest);
    }
  });
  return sessions;
}
