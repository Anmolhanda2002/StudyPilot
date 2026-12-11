import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../core/logger.js';

let client: Redis | null = null;

/** Shared Redis connection (rate limiting, BullMQ). Null when REDIS_URL is not configured. */
export function getRedis(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (!client) {
    client = new Redis(env.REDIS_URL, {
      // Required by BullMQ for blocking commands.
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    client.on('error', (err) => logger.error({ err: err.message }, 'Redis error'));
  }
  return client;
}

export function isRedisReady(): boolean {
  return client?.status === 'ready';
}

export async function closeRedis(): Promise<void> {
  if (client) {
    await client.quit().catch(() => undefined);
    client = null;
  }
}
