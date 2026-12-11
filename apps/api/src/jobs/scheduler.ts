import { logger } from '../core/logger.js';
import { expireStaleQuizAttempts } from '../modules/ai-quizzes/quizzes.service.js';
import { autoSubmitExpiredAttempts } from '../modules/mock-exams/mock-exams.service.js';
import { expireSubscriptions } from '../modules/subscriptions/subscriptions.service.js';
import { sendFlashcardReminders, sendStudySessionReminders } from './reminders.js';

interface Task {
  name: string;
  everyMs: number;
  run: () => Promise<unknown>;
}

/** Periodic maintenance tasks. Exactly one process should run the scheduler. */
export const TASKS: Task[] = [
  { name: 'expire-quiz-attempts', everyMs: 60_000, run: expireStaleQuizAttempts },
  { name: 'auto-submit-exams', everyMs: 30_000, run: autoSubmitExpiredAttempts },
  { name: 'expire-subscriptions', everyMs: 15 * 60_000, run: expireSubscriptions },
  { name: 'study-session-reminders', everyMs: 60 * 60_000, run: () => sendStudySessionReminders() },
  { name: 'flashcard-reminders', everyMs: 60 * 60_000, run: () => sendFlashcardReminders() },
];

export function startScheduler(tasks: Task[] = TASKS): () => void {
  const running = new Set<string>();
  const timers = tasks.map((task) =>
    setInterval(() => {
      if (running.has(task.name)) return; // never overlap a slow run with the next tick
      running.add(task.name);
      task
        .run()
        .then((result) => logger.debug({ task: task.name, result }, 'Scheduled task finished'))
        .catch((err: unknown) => logger.error({ err, task: task.name }, 'Scheduled task failed'))
        .finally(() => running.delete(task.name));
    }, task.everyMs),
  );
  logger.info({ tasks: tasks.map((t) => t.name) }, 'Scheduler started');
  return () => timers.forEach(clearInterval);
}
