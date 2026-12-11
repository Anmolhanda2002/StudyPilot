'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ListChecks, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Card, EmptyState, ErrorAlert, LinkButton, PageHeader, Pagination, Skeleton, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';
import type { QuizAttemptListItem, QuizListItem } from '@/lib/types';

export default function QuizzesPage() {
  const [tab, setTab] = useState<'quizzes' | 'history'>('quizzes');
  const [page, setPage] = useState(1);
  const quizzes = useQuery({
    queryKey: ['quizzes', page],
    queryFn: () => api.list<QuizListItem>('/quizzes', { page, limit: 15 }),
    placeholderData: keepPreviousData,
    enabled: tab === 'quizzes',
    refetchInterval: (q) => (q.state.data?.items.some((x) => x.status === 'generating') ? 3000 : false),
  });
  const history = useQuery({
    queryKey: ['quiz-attempts', page],
    queryFn: () => api.list<QuizAttemptListItem>('/quiz-attempts', { page, limit: 15 }),
    placeholderData: keepPreviousData,
    enabled: tab === 'history',
  });
  const active = tab === 'quizzes' ? quizzes : history;

  return (
    <div>
      <PageHeader
        title="Quizzes"
        description="Practise with AI-generated quizzes from your documents and syllabus, or previous-year questions."
        actions={
          <LinkButton href="/quizzes/new">
            <Plus className="size-4" /> New quiz
          </LinkButton>
        }
      />
      <div className="mb-4">
        <Tabs
          value={tab}
          onChange={(v) => {
            setTab(v);
            setPage(1);
          }}
          options={[
            { value: 'quizzes', label: 'My quizzes' },
            { value: 'history', label: 'Attempt history' },
          ]}
        />
      </div>
      <ErrorAlert error={active.error} onRetry={() => active.refetch()} className="mb-4" />
      {active.isPending ? (
        <Skeleton className="h-64" />
      ) : tab === 'quizzes' ? (
        quizzes.data?.items.length === 0 ? (
          <EmptyState icon={<ListChecks className="size-8" />} title="No quizzes yet" description="Create one from a document, chapter, topic or past papers." action={<LinkButton href="/quizzes/new">Create a quiz</LinkButton>} />
        ) : (
          <Card>
            <ul className="divide-y divide-slate-100">
              {quizzes.data?.items.map((q) => (
                <li key={q._id}>
                  <Link href={`/quizzes/${q._id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{q.title}</p>
                      <p className="text-xs text-slate-500">
                        {q.questionCount || q.config.numQuestions} questions · {q.config.difficulty} · {q.source.type.replace('_', ' ')} · {timeAgo(q.createdAt)}
                      </p>
                    </div>
                    {q.attempts > 0 && <span className="text-xs text-slate-500">Best {q.bestAccuracy ?? 0}% · {q.attempts} attempt{q.attempts === 1 ? '' : 's'}</span>}
                    <Badge tone={q.status === 'ready' ? 'green' : q.status === 'failed' ? 'red' : 'amber'}>{q.status === 'generating' ? 'Generating…' : q.status}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )
      ) : history.data?.items.length === 0 ? (
        <EmptyState title="No attempts yet" description="Your quiz results will appear here." />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {history.data?.items.map((a) => (
              <li key={a._id}>
                <Link href={`/quizzes/attempts/${a._id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{a.quiz?.title ?? 'Deleted quiz'}</p>
                    <p className="text-xs text-slate-500">{formatDateTime(a.submittedAt ?? a.startedAt)}</p>
                  </div>
                  {a.result && a.status !== 'in_progress' ? (
                    <span className="text-sm font-medium text-slate-700">
                      {a.result.score}/{a.result.maxScore} · {a.result.accuracy ?? 0}%
                    </span>
                  ) : (
                    <Badge tone="amber">In progress</Badge>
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
