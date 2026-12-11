import { ApiClient, ApiError } from '@asp/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

type Listener = () => void;
const expiredListeners = new Set<Listener>();

/**
 * One client for the whole app. The access token lives only in memory; the refresh token is an
 * httpOnly cookie the browser sends to /api/v1/auth, so a reload restores the session via refresh().
 */
export const api = new ApiClient({
  baseUrl: API_URL,
  clientType: 'web',
  onSessionExpired: () => expiredListeners.forEach((l) => l()),
});

export function onSessionExpired(listener: Listener) {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
}

export { ApiError };
