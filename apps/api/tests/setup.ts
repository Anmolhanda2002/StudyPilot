import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { inject } from 'vitest';

// Must run before any application module is imported, because `env` is validated at import.
const base = inject('mongoUri').replace(/\/?(\?.*)?$/, '');
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: `${base}/asp_test_${randomUUID().slice(0, 8)}`,
  JWT_ACCESS_SECRET: 'test-access-secret-that-is-long-enough-123456',
  JWT_REFRESH_SECRET: 'test-refresh-secret-that-is-long-enough-654321',
  RATE_LIMIT_MAX: '100000',
  AUTH_RATE_LIMIT_MAX: '100000',
  MAX_FAILED_LOGINS: '5',
  APP_WEB_URL: 'http://localhost:3000',
  MAIL_TRANSPORT: 'log',
  STORAGE_LOCAL_DIR: path.join(os.tmpdir(), `asp-test-storage-${randomUUID().slice(0, 8)}`),
  AI_DEV_FALLBACK: 'true',
  AI_PROVIDERS: 'gemini,groq,ollama',
  // Never let a developer's real credentials or services leak into tests.
  GEMINI_API_KEY: '',
  GROQ_API_KEY: '',
  OLLAMA_BASE_URL: '',
  REDIS_URL: '',
  QUEUE_DRIVER: 'inline',
  VECTOR_STORE: 'mongo',
  EMBEDDING_PROVIDER: 'local',
  STORAGE_DRIVER: 'local',
  PAYMENT_PROVIDER: 'manual',
});
