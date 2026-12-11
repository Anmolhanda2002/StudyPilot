'use client';

import type { AppNotification } from '@asp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, Card, EmptyState, ErrorAlert, PageHeader, Pagination, Skeleton, Tabs } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { timeAgo } from '@/lib/format';

/** Maps API deep links to routes that exist in this app. */
function webRoute(route?: string) {
  if (!route || !route.startsWith('/')) return null;
  return route;
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [unread, setUnread] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['notifications', unread, page],
    queryFn: () => api.list<AppNotification>('/notifications', { page, limit: 20, ...(unread === 'unread' ? { unread: true } : {}) }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const markRead = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: refresh });
  const markAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => {
      toast('All notifications marked as read');
      refresh();
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/notifications/${id}`), onSuccess: refresh });

  function open(n: AppNotification) {
    if (!n.readAt) markRead.mutate(n._id);
    const route = webRoute(n.data?.route);
    if (route) router.push(route);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        actions={
          <Button variant="secondary" onClick={() => markAll.mutate()} loading={markAll.isPending}>
            <CheckCheck className="size-4" /> Mark all read
          </Button>
        }
      />
      <div className="mb-4">
        <Tabs value={unread} onChange={(v) => { setUnread(v); setPage(1); }} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }]} />
      </div>
      <ErrorAlert error={q.error} onRetry={() => q.refetch()} className="mb-4" />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.data?.items.length === 0 ? (
        <EmptyState icon={<Bell className="size-8" />} title={unread === 'unread' ? 'No unread notifications' : 'No notifications yet'} description="Updates about documents, quizzes, exam results and reminders appear here." />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {q.data?.items.map((n) => (
              <li key={n._id} className={clsx('flex items-start gap-3 px-5 py-4', !n.readAt && 'bg-indigo-50/40')}>
                <span className={clsx('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-indigo-600')} aria-hidden />
                <button onClick={() => open(n)} className="min-w-0 flex-1 text-left">
                  <p className={clsx('text-sm', n.readAt ? 'text-slate-700' : 'font-semibold text-slate-900')}>{n.title}</p>
                  {n.body && <p className="mt-0.5 text-sm text-slate-500">{n.body}</p>}
                  <p className="mt-1 text-xs text-slate-400">{timeAgo(n.createdAt)}</p>
                </button>
                <button onClick={() => remove.mutate(n._id)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600" aria-label="Delete notification">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {q.data && <Pagination page={page} totalPages={q.data.pagination.totalPages} onChange={setPage} />}
    </div>
  );
}
