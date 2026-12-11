'use client';

import type { Paginated } from '@asp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

type Query = Record<string, string | number | boolean | undefined | null>;

/** Paginated list with filters; filters reset the page. */
export function useList<T>(key: string, path: string, initial: Query = {}, opts: { enabled?: boolean; limit?: number } = {}) {
  const [filters, setFiltersState] = useState<Query>(initial);
  const [page, setPage] = useState(1);
  const query = useQuery<Paginated<T>>({
    queryKey: [key, path, filters, page],
    queryFn: () => api.list<T>(path, { ...filters, page, limit: opts.limit ?? 20 }),
    placeholderData: keepPreviousData,
    enabled: opts.enabled ?? true,
  });
  const setFilter = useCallback((k: string, v: string | number | boolean | undefined | null) => {
    const value = v === '' ? undefined : v;
    setFiltersState((f) => {
      if (f[k] === value) return f;
      setPage(1);
      return { ...f, [k]: value };
    });
  }, []);
  return { ...query, filters, setFilter, page, setPage, items: query.data?.items, meta: query.data?.pagination };
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Mutation that invalidates the given query keys on success. */
export function useApiMutation<TVars, TResult = unknown>(fn: (vars: TVars) => Promise<TResult>, invalidate: string[] = []) {
  const qc = useQueryClient();
  return useMutation<TResult, unknown, TVars>({
    mutationFn: fn,
    onSuccess: () => {
      for (const k of invalidate) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

/** Simple (non-paginated) GET. */
export function useGet<T>(key: unknown[], path: string, query?: Query, enabled = true) {
  return useQuery<T>({ queryKey: [...key, query], queryFn: () => api.get<T>(path, query), enabled });
}

/** All options of a paginated resource (up to 100) for select inputs. */
export function useOptions<T>(key: string, path: string, query: Query = {}, enabled = true) {
  return useQuery<T[]>({
    queryKey: [key, 'options', path, query],
    queryFn: async () => (await api.list<T>(path, { ...query, limit: 100 })).items,
    enabled,
    staleTime: 60_000,
  });
}
