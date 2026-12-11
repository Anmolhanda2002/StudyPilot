import type { RequestHandler } from 'express';

const MAX_DEPTH = 20;

/**
 * Removes MongoDB operator keys (`$where`, `$gt`, ...) and dotted keys from untrusted input,
 * in place. Express 5 makes `req.query` a getter, so we mutate the objects rather than
 * reassigning them. This is defence in depth: Zod schemas already reject non-string values.
 */
function strip(value: unknown, depth = 0): void {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) strip(item, depth + 1);
    return;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor') {
      delete obj[key];
    } else {
      strip(obj[key], depth + 1);
    }
  }
}

export const sanitizeInput: RequestHandler = (req, _res, next) => {
  strip(req.body);
  strip(req.query);
  strip(req.params);
  next();
};
