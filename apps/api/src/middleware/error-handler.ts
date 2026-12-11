import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../core/errors.js';
import { logger } from '../core/logger.js';
import type { ApiFailure } from '../core/response.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));
};

interface HttpLikeError {
  type?: string;
  status?: number;
  statusCode?: number;
}

function normalize(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (err instanceof ZodError) {
    return AppError.validation(
      err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  if (err instanceof mongoose.Error.ValidationError) {
    return AppError.validation(
      Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
    );
  }
  if (err instanceof mongoose.Error.CastError) {
    return AppError.badRequest(`Invalid value for "${err.path}"`);
  }
  if (typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000) {
    const keys = Object.keys((err as { keyPattern?: Record<string, unknown> }).keyPattern ?? {});
    return AppError.conflict(
      keys.length ? `A record with this ${keys.join(', ')} already exists` : 'Duplicate record',
    );
  }

  // body-parser / raw-body errors
  const httpErr = err as HttpLikeError;
  if (httpErr?.type === 'entity.parse.failed') return AppError.badRequest('Malformed JSON body');
  if (httpErr?.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  return new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}

/**
 * Centralised error handler. Only AppError messages reach clients; anything unexpected is
 * logged with the request id and returned as a generic 500 (no stack traces, no internals).
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const appError = normalize(err);

  if (appError.statusCode >= 500) {
    logger.error({ err, requestId: req.id, path: req.path }, 'Unhandled error');
  }

  if (res.headersSent) {
    res.end();
    return;
  }

  const body: ApiFailure = {
    success: false,
    message: appError.message,
    error: { code: appError.code, requestId: String(req.id) },
  };
  if (appError.details !== undefined) body.error.details = appError.details;
  res.status(appError.statusCode).json(body);
};
