import type { AuthPayload, User } from '@asp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onSessionExpired } from './api';
import { registerForPush, unregisterPush } from './push';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { name: string; email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  /** After change-password the API rotates tokens and returns a fresh session. */
  acceptSession: (payload: AuthPayload) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const qc = useQueryClient();

  const signedIn = useCallback((u: User) => {
    setUser(u);
    setStatus('signedIn');
    void registerForPush();
  }, []);

  // Restore the session from the refresh token in the keychain.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ok = await api.refresh();
        if (!ok) throw new Error('no session');
        const me = await api.get<User>('/auth/me');
        if (!cancelled) signedIn(me);
      } catch {
        if (!cancelled) setStatus('signedOut');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  useEffect(
    () =>
      onSessionExpired(() => {
        setUser(null);
        setStatus('signedOut');
        qc.clear();
      }),
    [qc],
  );

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      login: async (email, password) => {
        const payload = await api.login(email, password);
        signedIn(payload.user);
      },
      register: async (input) => {
        const payload = await api.register(input);
        signedIn(payload.user);
      },
      logout: async () => {
        await unregisterPush();
        await api.logout();
        qc.clear();
        setUser(null);
        setStatus('signedOut');
      },
      setUser: (u) => setUser(u),
      acceptSession: async (payload) => {
        api.tokens.setAccessToken(payload.accessToken);
        if (payload.refreshToken) await api.tokens.setRefreshToken(payload.refreshToken);
        setUser(payload.user);
      },
    }),
    [status, user, signedIn, qc],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
