'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ClipboardCheck, Clock, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Card, EmptyState, ErrorAlert, Input, PageHeader, Pagination, Skeleton, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { ExamListItem } from '@/lib/types';

interface MyAttempt {
  _id: string;
  mockExam: { _id: string; title: string; totalMarks: number } | null;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  result?: { score: number | null; maxScore: number | null };
}

export default function ExamsPage() {
  const [tab, setTab] = useState<'available' | 'attempts'>('available');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const exams = useQuery({
    queryKey: ['mock-exams', search, page],
    queryFn: () => api.list<ExamListItem>('/mock-exams', { search, page, limit: 12 }),
    placeholderData: keepPreviousData,
    enabled: tab === 'available',
  });
  const attempts = useQuery({
    queryKey: ['exam-attempts', page],
    queryFn: () => api.list<MyAttempt>('/exam-attempts', { page, limit: 15 }),
    placeholderData: keepPreviousData,
    enabled: tab === 'attempts',
  });
  const active = tab === 'available' ? exams : attempts;

  return (
    <div>
      <PageHeader title="Mock exams" description="Full-length, timed tests with real exam patterns, ranks and detailed analysis." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={tab} onChange={(v) => { setTab(v); setPage(1); }} options={[{ value: 'available', label: 'Available' }, { value: 'attempts', label: 'My attempts' }]} />
        {tab === 'available' && (
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input placeholder="Search exams…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-9" aria-label="Search exams" />
          </div>
        )}
      </div>
      <ErrorAlert error={active.error} onRetry={() => active.refetch()} className="mb-4" />
      {active.isPending ? (
        <Skeleton className="h-64" />
      ) : tab === 'available' ? (
        exams.data?.items.length === 0 ? (
          <EmptyState icon={<ClipboardCheck className="size-8" />} title="No exams available" description="Your institute hasn’t published any mock exams yet." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {exams.data?.items.map((e) => (
              <Link key={e._id} href={`/exams/${e._id}`}>
                <Card className="flex h-full flex-col p-5 transition hover:border-indigo-300 hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{e.title}</h3>
                    {e.hasAttemptInProgress ? <Badge tone="amber">In progress</Badge> : !e.isOpen ? <Badge>Opens soon</Badge> : null}
                  </div>
                  {e.examination && <p className="mt-1 text-xs text-slate-500">{e.examination.shortName ?? e.examination.name}</p>}
                  <div className="mt-auto space-y-1 pt-4 text-sm text-slate-600">
                    <p className="flex items-center gap-1.5">
                      <Clock className="size-4 text-slate-400" /> {e.durationMinutes} min · {e.totalMarks} marks
                    </p>
                    <p className="text-xs text-slate-500">
                      Attempts {e.attemptsUsed}/{e.maxAttempts}
                      {e.bestScore !== null ? ` · Best ${e.bestScore}` : ''}
                      {e.availableUntil ? ` · Closes ${formatDateTime(e.availableUntil)}` : ''}
                    </p>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )
      ) : attempts.data?.items.length === 0 ? (
        <EmptyState title="No attempts yet" description="Take a mock exam to see your results here." />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {attempts.data?.items.map((a) => (
              <li key={a._id}>
                <Link href={`/exams/attempts/${a._id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{a.mockExam?.title ?? 'Exam'} · Attempt {a.attemptNumber}</p>
                    <p className="text-xs text-slate-500">{formatDateTime(a.submittedAt ?? a.startedAt)}</p>
                  </div>
                  {a.status === 'in_progress' ? (
                    <Badge tone="amber">In progress</Badge>
                  ) : a.result?.score !== null && a.result?.score !== undefined ? (
                    <span className="text-sm font-medium">{a.result.score}/{a.result.maxScore ?? a.mockExam?.totalMarks}</span>
                  ) : (
                    <Badge>Result pending</Badge>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {active.data && <Pagination page={page} totalPages={active.data.pagination.totalPages} onChange={setPage} />}
    </div>
  );
}
