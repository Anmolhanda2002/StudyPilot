import type { Queue as BullQueueType } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../core/logger.js';
import { getRedis } from './redis.js';

/**
 * Background job queue.
 *
 *  - `inline` (default without Redis): jobs run in the API process on the next tick, with retries
 *    and exponential backoff. Good for development, tests and single-instance deployments.
 *  - `bullmq` (when REDIS_URL is set): jobs are persisted in Redis and executed by the separate
 *    worker process (`npm run worker`), so heavy ingestion never blocks API requests.
 *
 * Processors are plain async functions registered by name; the same code runs under both drivers.
 */

export interface JobPayloads {
  'document.process': { documentId: string };
  'quiz.generate': { quizId: string };
  'flashcards.generate': { jobId: string };
  'summary.generate': { documentId: string; userId: string };
  'notification.deliver': { notificationId: string };
}
export type JobName = keyof JobPayloads;

export interface JobContext {
  jobId: string;
  attempt: number;
  maxAttempts: number;
}
export type Processor<N extends JobName> = (data: JobPayloads[N], ctx: JobContext) => Promise<void>;

export interface EnqueueOptions {
  attempts?: number;
  backoffMs?: number;
  jobId?: string;
  delayMs?: number;
}

const QUEUE_NAME = 'asp-jobs';
const processors = new Map<JobName, Processor<JobName>>();

export function registerProcessor<N extends JobName>(name: N, fn: Processor<N>): void {
  processors.set(name, fn as Processor<JobName>);
}

export function hasProcessor(name: JobName): boolean {
  return processors.has(name);
}

// ------------------------------------------------------------------ inline driver
const pending = new Set<Promise<void>>();

async function runInline(name: JobName, data: unknown, jobId: string, attempts: number, backoffMs: number) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const fn = processors.get(name);
    if (!fn) {
      logger.error({ job: name }, 'No processor registered for job');
      return;
    }
    try {
      await fn(data as never, { jobId, attempt, maxAttempts: attempts });
      return;
    } catch (err) {
      logger.warn({ err, job: name, jobId, attempt }, 'Job attempt failed');
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, env.NODE_ENV === 'test' ? 5 : backoffMs * 2 ** (attempt - 1)));
      }
    }
  }
}

function enqueueInline(name: JobName, data: unknown, opts: Required<Omit<EnqueueOptions, 'jobId'>> & { jobId: string }) {
  const p: Promise<void> = new Promise<void>((resolve) => {
    setTimeout(() => {
      void runInline(name, data, opts.jobId, opts.attempts, opts.backoffMs).finally(resolve);
    }, opts.delayMs);
  }).finally(() => pending.delete(p));
  pending.add(p);
}

/** Resolves once every inline job (including jobs enqueued by jobs) has finished. Test helper. */
export async function waitForIdle(): Promise<void> {
  while (pending.size > 0) {
    await Promise.allSettled([...pending]);
  }
}

// ------------------------------------------------------------------ bullmq driver
type BullQueue = BullQueueType;
let bullQueue: BullQueue | null = null;

async function getBullQueue(): Promise<BullQueue> {
  if (!bullQueue) {
    const { Queue } = await import('bullmq');
    bullQueue = new Queue(QUEUE_NAME, {
      connection: getRedis()!,
      defaultJobOptions: { removeOnComplete: { count: 1000, age: 24 * 3600 }, removeOnFail: { count: 5000 } },
    });
  }
  return bullQueue;
}

// ------------------------------------------------------------------ public API
export async function enqueue<N extends JobName>(name: N, data: JobPayloads[N], opts: EnqueueOptions = {}): Promise<string> {
  const jobId = opts.jobId ?? randomUUID();
  const attempts = opts.attempts ?? 3;
  const backoffMs = opts.backoffMs ?? 2000;
  const delayMs = opts.delayMs ?? 0;

  if (env.QUEUE_DRIVER === 'bullmq') {
    const queue = await getBullQueue();
    await queue.add(name, data, { jobId, attempts, delay: delayMs, backoff: { type: 'exponential', delay: backoffMs } });
  } else {
    enqueueInline(name, data, { jobId, attempts, backoffMs, delayMs });
  }
  return jobId;
}

/** Starts the BullMQ worker (worker process only). */
export async function startBullWorker(concurrency = 4) {
  const { Worker } = await import('bullmq');
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const fn = processors.get(job.name as JobName);
      if (!fn) throw new Error(`No processor registered for ${job.name}`);
      await fn(job.data as never, {
        jobId: job.id ?? 'unknown',
        attempt: job.attemptsMade + 1,
        maxAttempts: job.opts.attempts ?? 1,
      });
    },
    { connection: getRedis()!, concurrency },
  );
  worker.on('failed', (job, err) => logger.error({ err, job: job?.name, jobId: job?.id }, 'Job failed'));
  worker.on('completed', (job) => logger.info({ job: job.name, jobId: job.id }, 'Job completed'));
  return worker;
}

export async function closeQueue(): Promise<void> {
  await bullQueue?.close();
  bullQueue = null;
}
