import type { Response } from 'express';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ApiSuccess<T> {
  success: true;
  message: string;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiFailure {
  success: false;
  message: string;
  error: { code: string; details?: unknown; requestId?: string };
}

/** The single place that shapes every successful API response. */
export function sendSuccess<T>(
  res: Response,
  data: T,
  options: { message?: string; status?: number; meta?: Record<string, unknown> } = {},
): Response<ApiSuccess<T>> {
  const body: ApiSuccess<T> = {
    success: true,
    message: options.message ?? 'Operation completed successfully',
    data,
  };
  if (options.meta) body.meta = options.meta;
  return res.status(options.status ?? 200).json(body);
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
}
