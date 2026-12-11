/**
 * Background worker process.
 *
 *   npm run worker -w @asp/api
 *
 * With Redis configured (QUEUE_DRIVER=bullmq) it consumes the job queue: document ingestion,
 * quiz generation, notification delivery. It also runs the periodic scheduler (expired exam
 * attempts, reminders, subscription expiry). Run exactly one scheduler: set RUN_SCHEDULER=false
 * on additional worker replicas.
 */
import { env } from './config/env.js';
import { logger } from './core/logger.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';
import './db/models.js';
import { closeQueue, startBullWorker } from './infra/queue.js';
import { closeRedis } from './infra/redis.js';
import './jobs/index.js';
import { startScheduler } from './jobs/scheduler.js';

async function main(): Promise<void> {
  await connectDatabase();
  const worker = env.QUEUE_DRIVER === 'bullmq' ? await startBullWorker(Number(process.env.WORKER_CONCURRENCY ?? 4)) : null;
  if (!worker) {
    logger.warn('QUEUE_DRIVER=inline: jobs run inside the API process; this worker only runs the scheduler');
  }
  const stopScheduler = process.env.RUN_SCHEDULER === 'false' ? () => undefined : startScheduler();
  logger.info({ queue: env.QUEUE_DRIVER }, 'Worker started');

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Worker shutting down');
    stopScheduler();
    await worker?.close();
    await closeQueue();
    await closeRedis();
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'Worker failed to start');
  process.exit(1);
});
