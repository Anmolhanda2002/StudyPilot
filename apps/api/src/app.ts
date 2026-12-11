import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { AppError } from './core/errors.js';
import { logger } from './core/logger.js';
import { sendSuccess } from './core/response.js';
import { isDatabaseReady } from './db/connection.js';
import { getOpenApiDocument } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createAuthLimiter, createGlobalLimiter } from './middleware/rate-limit.js';
import { requestId } from './middleware/request-id.js';
import { sanitizeInput } from './middleware/sanitize.js';
import auditLogsRouter from './modules/audit-logs/audit-logs.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import organizationsRouter from './modules/organizations/organizations.routes.js';
import { permissionsRouter, rolesRouter } from './modules/roles/roles.routes.js';
import usersRouter from './modules/users/users.routes.js';
import {
  chaptersRouter,
  coursesRouter,
  materialsRouter,
  progressRouter,
  subjectsRouter,
} from './modules/courses/courses.routes.js';
import dashboardRouter from './modules/dashboard/dashboard.routes.js';
import documentsRouter from './modules/documents/documents.routes.js';
import notificationsRouter from './modules/notifications/notifications.routes.js';
import tutorRouter from './modules/ai-tutor/tutor.routes.js';
import { quizAttemptsRouter, quizzesRouter } from './modules/ai-quizzes/quizzes.routes.js';
import flashcardsRouter from './modules/flashcards/flashcards.routes.js';
import { studyPlansRouter, studySessionsRouter } from './modules/study-planner/study-plans.routes.js';
import { examAttemptsRouter, mockExamsRouter } from './modules/mock-exams/mock-exams.routes.js';
import analyticsRouter from './modules/analytics/analytics.routes.js';
import { isRedisReady } from './infra/redis.js';
import { paymentWebhooksRouter, subscriptionsRouter } from './modules/subscriptions/subscriptions.routes.js';
import './jobs/index.js';
import { examCategoriesRouter, examinationsRouter } from './modules/examinations/examinations.routes.js';
import { questionBanksRouter, questionsRouter } from './modules/question-bank/questions.routes.js';

export interface AppOptions {
  /** Overrides used by tests to exercise rate limiting deterministically. */
  rateLimit?: { windowMs?: number; max?: number; authMax?: number };
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).id,
      autoLogging: { ignore: (req) => req.url?.startsWith('/health') ?? false },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      // Requests without an Origin (mobile apps, curl, server-to-server) are not browser
      // cross-site requests, so CORS does not apply to them.
      origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Client-Type', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy'],
      maxAge: 600,
    }),
  );
  // Payment webhooks verify a signature over the raw body, so they mount before JSON parsing.
  app.use('/api/v1/webhooks/payments', paymentWebhooksRouter);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitizeInput);

  const windowMs = options.rateLimit?.windowMs ?? env.RATE_LIMIT_WINDOW_MS;
  app.use(createGlobalLimiter(windowMs, options.rateLimit?.max ?? env.RATE_LIMIT_MAX));
  const authLimiter = createAuthLimiter(
    windowMs,
    options.rateLimit?.authMax ?? env.AUTH_RATE_LIMIT_MAX,
  );

  // Health probes (no auth; reveal nothing beyond up/down).
  app.get('/health', (_req, res) => {
    sendSuccess(res, { status: 'ok', uptime: Math.round(process.uptime()) });
  });
  app.get('/health/ready', (_req, res) => {
    if (!isDatabaseReady()) throw AppError.unavailable('Database is not connected');
    if (env.REDIS_URL && !isRedisReady()) throw AppError.unavailable('Redis is not connected');
    sendSuccess(res, { status: 'ready', database: 'up', ...(env.REDIS_URL ? { redis: 'up' } : {}) });
  });

  if (env.API_DOCS_ENABLED) {
    app.get('/api/docs/openapi.json', (_req, res) => {
      res.json(getOpenApiDocument());
    });
    app.use(
      '/api/docs',
      // Swagger UI needs inline scripts/styles; relax CSP for this route only.
      helmet({ contentSecurityPolicy: false }),
      swaggerUi.serve,
      swaggerUi.setup(getOpenApiDocument(), { customSiteTitle: 'AI Study Platform API' }),
    );
  }

  const v1 = Router();
  v1.use('/auth', createAuthRouter(authLimiter));
  v1.use('/users', usersRouter);
  v1.use('/roles', rolesRouter);
  v1.use('/permissions', permissionsRouter);
  v1.use('/organizations', organizationsRouter);
  v1.use('/audit-logs', auditLogsRouter);
  v1.use('/exam-categories', examCategoriesRouter);
  v1.use('/examinations', examinationsRouter);
  v1.use('/courses', coursesRouter);
  v1.use('/subjects', subjectsRouter);
  v1.use('/chapters', chaptersRouter);
  v1.use('/materials', materialsRouter);
  v1.use('/progress', progressRouter);
  v1.use('/question-banks', questionBanksRouter);
  v1.use('/questions', questionsRouter);
  v1.use('/dashboard', dashboardRouter);
  v1.use('/documents', documentsRouter);
  v1.use('/notifications', notificationsRouter);
  v1.use('/tutor', tutorRouter);
  v1.use('/quizzes', quizzesRouter);
  v1.use('/quiz-attempts', quizAttemptsRouter);
  v1.use('/flashcards', flashcardsRouter);
  v1.use('/study-plans', studyPlansRouter);
  v1.use('/study-sessions', studySessionsRouter);
  v1.use('/mock-exams', mockExamsRouter);
  v1.use('/exam-attempts', examAttemptsRouter);
  v1.use('/analytics', analyticsRouter);
  v1.use('/subscriptions', subscriptionsRouter);
  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
