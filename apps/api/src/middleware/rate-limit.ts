import { rateLimit, type Options } from 'express-rate-limit';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import type { ApiFailure } from '../core/response.js';
import { getRedis } from '../infra/redis.js';

/**
 * With REDIS_URL configured the counters live in Redis, so limits are shared by every API
 * instance; otherwise the in-process store is used (correct for a single instance).
 */
function redisStore(prefix: string): Partial<Options> {
  const redis = getRedis();
  if (!redis) return {};
  return {
    store: new RedisStore({
      prefix: `rl:${prefix}:`,
      sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<RedisReply>,
    }),
  };
}

function limiter(windowMs: number, limit: number, message: string, extra: Partial<Options> = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      const body: ApiFailure = {
        success: false,
        message,
        error: { code: 'RATE_LIMITED', requestId: String(req.id) },
      };
      res.status(429).json(body);
    },
    ...extra,
  });
}

export function createGlobalLimiter(windowMs: number, limit: number) {
  return limiter(windowMs, limit, 'Too many requests, please slow down', redisStore('global'));
}

/** Stricter limiter for credential endpoints (login, register, password reset). */
export function createAuthLimiter(windowMs: number, limit: number) {
  return limiter(windowMs, limit, 'Too many authentication attempts, please try again later', redisStore('auth'));
}
