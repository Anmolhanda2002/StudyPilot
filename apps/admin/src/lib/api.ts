import { ApiClient, ApiError } from '@asp/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

let expiredHandler: (() => void) | null = null;

/** One client per tab: the access token lives in memory, the refresh token in an httpOnly cookie. */
export const api = new ApiClient({
  baseUrl: API_URL,
  clientType: 'web',
  onSessionExpired: () => expiredHandler?.(),
});

export function onSessionExpired(fn: (() => void) | null) {
  expiredHandler = fn;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}

export function fieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError ? err.fieldErrors : {};
}

/** Removes empty strings / undefined so optional fields are omitted rather than sent blank. */
export function clean<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === '') continue;
    out[k] = v;
  }
  return out as Partial<T>;
}

export { ApiError };
