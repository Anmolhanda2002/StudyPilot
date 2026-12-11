import type { Server } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './core/logger.js';
import { bootstrapPlatform } from './db/bootstrap.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';
import { ensureSuperAdmin } from './db/super-admin.js';
import { closeQueue } from './infra/queue.js';
import { closeRedis } from './infra/redis.js';
import { startScheduler } from './jobs/scheduler.js';

async function main(): Promise<void> {
  await connectDatabase();
  await bootstrapPlatform();
  await ensureSuperAdmin();

  const app = createApp();
  const server: Server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, `API listening on http://localhost:${env.PORT}`);
    if (env.API_DOCS_ENABLED) logger.info(`API docs at http://localhost:${env.PORT}/api/docs`);
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 35_000;

  // Without Redis there is no separate worker, so the API process runs the periodic tasks.
  // With BullMQ, the worker process (npm run worker) owns the scheduler instead.
  const stopScheduler =
    env.QUEUE_DRIVER === 'inline' && process.env.RUN_SCHEDULER !== 'false' ? startScheduler() : () => undefined;

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    stopScheduler();
    server.close(() => {
      void closeQueue()
        .then(closeRedis)
        .then(disconnectDatabase)
        .finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error({ reason }, 'Unhandled promise rejection'));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to start API');
  process.exit(1);
});
