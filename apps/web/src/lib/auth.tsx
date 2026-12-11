'use client';

import type { AuthPayload, User } from '@asp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onSessionExpired } from './api';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthState {
  status: Status;
  user: User | null;
  login(email: string, password: string): Promise<void>;
  register(input: { name: string; email: string; password: string; preferredLanguage?: string }): Promise<void>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
  setUser(user: User): void;
  acceptSession(payload: AuthPayload): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const queryClient = useQueryClient();

  const clear = useCallback(() => {
    setUserState(null);
    setStatus('anonymous');
    queryClient.clear();
  }, [queryClient]);

  // Restore the session from the refresh cookie on first load.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await api.refresh().catch(() => false);
      if (!ok) {
        if (!cancelled) setStatus('anonymous');
        return;
      }
      try {
        const me = await api.get<User>('/auth/me');
        if (!cancelled) {
          setUserState(me);
          setStatus('authenticated');
        }
      } catch {
        if (!cancelled) setStatus('anonymous');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => onSessionExpired(clear), [clear]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      async login(email, password) {
        const payload = await api.login(email, password);
        setUserState(payload.user);
        setStatus('authenticated');
      },
      async register(input) {
        const payload = await api.register(input);
        setUserState(payload.user);
        setStatus('authenticated');
      },
      async logout() {
        await api.logout();
        clear();
      },
      async logoutAll() {
        try {
          await api.post('/auth/logout-all');
        } finally {
          api.tokens.setAccessToken(null);
          clear();
        }
      },
      setUser: (u) => setUserState(u),
      acceptSession(payload) {
        api.tokens.setAccessToken(payload.accessToken);
        setUserState(payload.user);
      },
    }),
    [status, user, clear],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
