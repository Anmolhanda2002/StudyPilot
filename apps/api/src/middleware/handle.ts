import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { z, ZodType } from 'zod';
import { AppError } from '../core/errors.js';
import type { AuthContext } from '../core/express.js';

interface Schemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

type Out<S extends Schemas, K extends keyof Schemas> = S[K] extends ZodType
  ? z.output<S[K]>
  : undefined;

export interface HandlerContext<S extends Schemas> {
  body: Out<S, 'body'>;
  query: Out<S, 'query'>;
  params: Out<S, 'params'>;
  req: Request;
  res: Response;
}

export interface ValidationIssue {
  location: 'body' | 'query' | 'params';
  path: string;
  message: string;
}

/**
 * Wraps a controller with Zod validation of body, query and params, and hands the controller
 * fully-typed, already-parsed input. Unknown keys are stripped by the schemas, so operator
 * payloads such as `{ "$gt": "" }` never reach a service.
 */
export function handle<S extends Schemas>(
  schemas: S,
  fn: (ctx: HandlerContext<S>) => Promise<unknown> | unknown,
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const issues: ValidationIssue[] = [];
    const parsed: Record<string, unknown> = {};

    for (const location of ['body', 'query', 'params'] as const) {
      const schema = schemas[location];
      if (!schema) continue;
      const result = schema.safeParse(req[location] ?? {});
      if (result.success) {
        parsed[location] = result.data;
      } else {
        for (const issue of result.error.issues) {
          issues.push({ location, path: issue.path.join('.'), message: issue.message });
        }
      }
    }

    if (issues.length > 0) {
      next(AppError.validation(issues));
      return;
    }

    req.validated = parsed;
    await fn({
      body: parsed.body as Out<S, 'body'>,
      query: parsed.query as Out<S, 'query'>,
      params: parsed.params as Out<S, 'params'>,
      req,
      res,
    });
  };
}

/** Returns the authenticated caller or throws 401. Use inside handlers behind `authenticate`. */
export function requireAuth(req: Request): AuthContext {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}
