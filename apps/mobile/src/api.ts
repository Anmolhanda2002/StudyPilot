import { ApiClient, ApiError, type TokenStore } from '@asp/shared';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const REFRESH_KEY = 'asp.refreshToken';

/**
 * API origin. EXPO_PUBLIC_API_URL wins over app.json `extra.apiUrl`.
 * On a physical device `localhost` is the phone itself: use your computer's LAN IP.
 */
export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ||
  ((Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? 'http://localhost:4000');

/** Access token in memory only; the refresh token lives in the OS keychain/keystore. */
function secureTokenStore(): TokenStore {
  let access: string | null = null;
  return {
    getAccessToken: () => access,
    setAccessToken: (t) => {
      access = t;
    },
    getRefreshToken: async () => {
      try {
        return await SecureStore.getItemAsync(REFRESH_KEY);
      } catch {
        return null;
      }
    },
    setRefreshToken: async (t) => {
      try {
        if (t) await SecureStore.setItemAsync(REFRESH_KEY, t);
        else await SecureStore.deleteItemAsync(REFRESH_KEY);
      } catch {
        /* keychain unavailable: session simply won't persist */
      }
    },
  };
}

type Listener = () => void;
const expiredListeners = new Set<Listener>();
export const onSessionExpired = (l: Listener) => {
  expiredListeners.add(l);
  return () => {
    expiredListeners.delete(l);
  };
};

export const api = new ApiClient({
  baseUrl: API_URL,
  clientType: 'mobile',
  tokens: secureTokenStore(),
  onSessionExpired: () => expiredListeners.forEach((l) => l()),
});

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.isPlanLimit) return `${err.message} Upgrade your plan on the web for higher limits.`;
    const fields = Object.values(err.fieldErrors);
    if (err.code === 'VALIDATION_ERROR' && fields.length) return fields.join('\n');
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}

export { ApiError };
