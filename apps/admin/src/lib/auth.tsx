'use client';

import type { Permission, User } from '@asp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onSessionExpired } from './api';

export const STAFF_ROLES = ['super_admin', 'admin', 'instructor'] as const;
export const ROLE_RANK: Record<string, number> = { super_admin: 100, admin: 50, instructor: 20, student: 10 };

export class StudentAccountError extends Error {
  constructor() {
    super('This dashboard is for staff. Students should sign in to the student app.');
  }
}

interface AuthState {
  user: User | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: Permission) => boolean;
  isSuperAdmin: boolean;
  reload: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const qc = useQueryClient();

  const accept = useCallback(async (u: User) => {
    if (!STAFF_ROLES.includes(u.role as (typeof STAFF_ROLES)[number])) {
      await api.logout();
      setUser(null);
      setStatus('anonymous');
      throw new StudentAccountError();
    }
    setUser(u);
    setStatus('authenticated');
  }, []);

  const reload = useCallback(async () => {
    const me = await api.get<User>('/auth/me');
    await accept(me);
  }, [accept]);

  useEffect(() => {
    onSessionExpired(() => {
      setUser(null);
      setStatus('anonymous');
      qc.clear();
    });
    let cancelled = false;
    (async () => {
      try {
        if (await api.refresh()) {
          const me = await api.get<User>('/auth/me');
          if (!cancelled) await accept(me);
          return;
        }
      } catch {
        /* fall through */
      }
      if (!cancelled) setStatus('anonymous');
    })();
    return () => {
      cancelled = true;
      onSessionExpired(null);
    };
  }, [accept, qc]);

  const login = useCallback(
    async (email: string, password: string) => {
      await api.login(email, password);
      // /auth/me includes the effective permission list.
      await reload();
    },
    [reload],
  );

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    setStatus('anonymous');
    qc.clear();
  }, [qc]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      status,
      login,
      logout,
      reload,
      can: (p) => !!user?.permissions?.includes(p),
      isSuperAdmin: user?.role === 'super_admin',
    }),
    [user, status, login, logout, reload],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
