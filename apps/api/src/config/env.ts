import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const csv = z.string().transform((v) =>
  v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

/**
 * Environment schema. Everything the API needs at runtime is validated here, once,
 * at startup. Other modules import `env` instead of reading `process.env` directly.
 *
 * Later-phase services (Redis, Qdrant, Gemini, Groq, object storage) are added to this
 * schema in the phase that introduces them, so a missing key fails fast with a clear message.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    MONGODB_URI: z
      .string({ error: 'MONGODB_URI is required (e.g. mongodb://localhost:27017/ai_study)' })
      .regex(/^mongodb(\+srv)?:\/\//, 'MONGODB_URI must start with mongodb:// or mongodb+srv://'),

    JWT_ACCESS_SECRET: z
      .string({ error: 'JWT_ACCESS_SECRET is required' })
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z
      .string({ error: 'JWT_REFRESH_SECRET is required' })
      .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ISSUER: z.string().default('ai-study-platform'),
    JWT_AUDIENCE: z.string().default('ai-study-platform-clients'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(180).default(30),

    API_DOCS_ENABLED: bool.optional(),
    CORS_ORIGINS: csv.default(['http://localhost:3000', 'http://localhost:3001']),
    COOKIE_SECURE: bool.optional(),
    COOKIE_DOMAIN: z.string().optional(),

    APP_WEB_URL: z.url().default('http://localhost:3000'),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(48),
    MAX_FAILED_LOGINS: z.coerce.number().int().min(3).max(50).default(5),
    LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),

    MAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
    MAIL_FROM: z.string().default('AI Study Platform <no-reply@localhost>'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_SECURE: bool.optional(),

    SEED_SUPER_ADMIN_EMAIL: z.email().optional(),
    SEED_SUPER_ADMIN_PASSWORD: z.string().optional(),
    SEED_SUPER_ADMIN_NAME: z.string().default('Super Admin'),

    // --- Phase 4: storage, queue, ingestion, vectors ---
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('./storage'),
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().default('us-east-1'),
    S3_ENDPOINT: z.url().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: bool.optional(),
    REDIS_URL: z.string().regex(/^rediss?:\/\//, 'REDIS_URL must start with redis:// or rediss://').optional(),
    QUEUE_DRIVER: z.enum(['inline', 'bullmq']).optional(),
    VECTOR_STORE: z.enum(['mongo', 'qdrant']).default('mongo'),
    QDRANT_URL: z.url().optional(),
    QDRANT_API_KEY: z.string().optional(),
    QDRANT_COLLECTION: z.string().regex(/^[a-zA-Z0-9_-]+$/).default('asp_chunks'),
    EMBEDDING_PROVIDER: z.enum(['local', 'gemini', 'ollama']).default('local'),
    EMBEDDING_MODEL: z.string().optional(),
    MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(200).default(20),
    OCR_ENABLED: bool.default(false),
    OCR_LANGUAGES: z.string().regex(/^[a-z_]+(\+[a-z_]+)*$/).default('eng'),
    CHUNK_SIZE: z.coerce.number().int().min(200).max(8000).default(1200),
    CHUNK_OVERLAP: z.coerce.number().int().min(0).max(2000).default(200),

    // --- Phase 5: LLM providers ---
    AI_PROVIDERS: csv.default(['gemini', 'groq', 'ollama']),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).default(60_000),
    // Deterministic offline generator used when no provider is configured. Never in production.
    AI_DEV_FALLBACK: bool.optional(),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
    GROQ_API_KEY: z.string().optional(),
    GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
    OLLAMA_BASE_URL: z.url().optional(),
    OLLAMA_MODEL: z.string().default('llama3.1'),

    // --- Phase 9: payments, push ---
    PAYMENT_PROVIDER: z.enum(['manual', 'razorpay']).default('manual'),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    EXPO_ACCESS_TOKEN: z.string().optional(),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.JWT_ACCESS_SECRET === cfg.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET',
      });
    }
    if (cfg.MAIL_TRANSPORT === 'smtp' && !cfg.SMTP_HOST) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST is required when MAIL_TRANSPORT=smtp',
      });
    }
    if (cfg.STORAGE_DRIVER === 's3' && !cfg.S3_BUCKET) {
      ctx.addIssue({ code: 'custom', path: ['S3_BUCKET'], message: 'S3_BUCKET is required when STORAGE_DRIVER=s3' });
    }
    if (cfg.QUEUE_DRIVER === 'bullmq' && !cfg.REDIS_URL) {
      ctx.addIssue({ code: 'custom', path: ['REDIS_URL'], message: 'REDIS_URL is required when QUEUE_DRIVER=bullmq' });
    }
    if (cfg.VECTOR_STORE === 'qdrant' && !cfg.QDRANT_URL) {
      ctx.addIssue({ code: 'custom', path: ['QDRANT_URL'], message: 'QDRANT_URL is required when VECTOR_STORE=qdrant' });
    }
    if (cfg.EMBEDDING_PROVIDER === 'gemini' && !cfg.GEMINI_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['GEMINI_API_KEY'], message: 'GEMINI_API_KEY is required when EMBEDDING_PROVIDER=gemini' });
    }
    if (cfg.EMBEDDING_PROVIDER === 'ollama' && !cfg.OLLAMA_BASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['OLLAMA_BASE_URL'], message: 'OLLAMA_BASE_URL is required when EMBEDDING_PROVIDER=ollama' });
    }
    if (cfg.CHUNK_OVERLAP >= cfg.CHUNK_SIZE) {
      ctx.addIssue({ code: 'custom', path: ['CHUNK_OVERLAP'], message: 'CHUNK_OVERLAP must be smaller than CHUNK_SIZE' });
    }
    if (
      cfg.PAYMENT_PROVIDER === 'razorpay' &&
      (!cfg.RAZORPAY_KEY_ID || !cfg.RAZORPAY_KEY_SECRET || !cfg.RAZORPAY_WEBHOOK_SECRET)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET are required for razorpay',
      });
    }
    if (cfg.NODE_ENV === 'production') {
      if (cfg.AI_DEV_FALLBACK === true) {
        ctx.addIssue({ code: 'custom', path: ['AI_DEV_FALLBACK'], message: 'AI_DEV_FALLBACK cannot be enabled in production' });
      }
      if (cfg.MAIL_TRANSPORT === 'log') {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_TRANSPORT'],
          message:
            'MAIL_TRANSPORT=log is not allowed in production (it would write reset links to logs)',
        });
      }
      if (cfg.COOKIE_SECURE === false) {
        ctx.addIssue({
          code: 'custom',
          path: ['COOKIE_SECURE'],
          message: 'COOKIE_SECURE cannot be false in production',
        });
      }
    }
  });

type ParsedEnv = z.infer<typeof envSchema>;
export type Env = Readonly<
  Omit<ParsedEnv, 'COOKIE_SECURE' | 'API_DOCS_ENABLED' | 'QUEUE_DRIVER' | 'AI_DEV_FALLBACK'> & {
    COOKIE_SECURE: boolean;
    API_DOCS_ENABLED: boolean;
    QUEUE_DRIVER: 'inline' | 'bullmq';
    AI_DEV_FALLBACK: boolean;
  }
>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  // Empty strings count as "unset", so blank placeholders in .env fall back to defaults or errors.
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v !== ''),
  );
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new EnvValidationError(
      parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  const cfg = parsed.data;
  return Object.freeze({
    ...cfg,
    COOKIE_SECURE: cfg.COOKIE_SECURE ?? cfg.NODE_ENV === 'production',
    API_DOCS_ENABLED: cfg.API_DOCS_ENABLED ?? cfg.NODE_ENV !== 'production',
    QUEUE_DRIVER: cfg.QUEUE_DRIVER ?? (cfg.REDIS_URL ? 'bullmq' : 'inline'),
    AI_DEV_FALLBACK: cfg.AI_DEV_FALLBACK ?? cfg.NODE_ENV !== 'production',
  });
}

function loadOrExit(): Env {
  try {
    return loadEnv(process.env);
  } catch (err) {
    if (err instanceof EnvValidationError) {
      // The logger depends on env, so this is the one place we write to stderr directly.
      process.stderr.write(`\n${err.message}\n\nCopy apps/api/.env.example to apps/api/.env and fill in the values.\n\n`);
      process.exit(1);
    }
    throw err;
  }
}

export const env: Env = loadOrExit();
