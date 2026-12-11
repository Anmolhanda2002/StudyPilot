'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Play, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Badge, Button, Card, ErrorAlert, LinkButton, Loading } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { QuizAttemptListItem, QuizAttemptView, QuizListItem } from '@/lib/types';

export default function QuizDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();

  const quiz = useQuery({
    queryKey: ['quiz', id],
    queryFn: () => api.get<QuizListItem>(`/quizzes/${id}`),
    refetchInterval: (q) => (q.state.data?.status === 'generating' ? 2500 : false),
  });
  const attempts = useQuery({ queryKey: ['quiz-attempts', 'for', id], queryFn: () => api.list<QuizAttemptListItem>('/quiz-attempts', { quiz: id, limit: 20 }) });

  const start = useMutation({
    mutationFn: () => api.post<QuizAttemptView>(`/quizzes/${id}/attempts`),
    onSuccess: (v) => router.push(`/quizzes/attempts/${v.attempt._id}`),
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/quizzes/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quizzes'] });
      router.replace('/quizzes');
    },
  });

  if (quiz.isPending) return <Loading />;
  if (quiz.isError) return <ErrorAlert error={quiz.error} onRetry={() => quiz.refetch()} />;
  const q = quiz.data;
  const inProgress = attempts.data?.items.find((a) => a.status === 'in_progress');

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/quizzes" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Quizzes
      </Link>
      <Card className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">{q.title}</h1>
            <p className="mt-1 text-sm text-slate-500">Created {formatDateTime(q.createdAt)}</p>
          </div>
          <Badge tone={q.status === 'ready' ? 'green' : q.status === 'failed' ? 'red' : 'amber'}>{q.status}</Badge>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-slate-500">Questions</dt>
            <dd className="font-medium">{q.questionCount || q.config.numQuestions}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Difficulty</dt>
            <dd className="font-medium capitalize">{q.config.difficulty}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Time limit</dt>
            <dd className="font-medium">{q.config.timeLimitMinutes ? `${q.config.timeLimitMinutes} min` : 'Untimed'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Negative marking</dt>
            <dd className="font-medium">{q.config.negativeMarking || 'None'}</dd>
          </div>
        </dl>
        <div className="mt-6 flex flex-wrap gap-2">
          {q.status === 'generating' && (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <Loader2 className="size-4 animate-spin text-indigo-600" /> Generating questions… this usually takes under a minute.
            </p>
          )}
          {q.status === 'failed' && <ErrorAlert error={new Error(q.generation?.error ?? 'Generation failed. Try again with a different source.')} className="w-full" />}
          {q.status === 'ready' && (
            <Button onClick={() => start.mutate()} loading={start.isPending}>
              <Play className="size-4" /> {inProgress ? 'Resume attempt' : 'Start quiz'}
            </Button>
          )}
          {q.status === 'failed' && <LinkButton href="/quizzes/new">Create another</LinkButton>}
          <Button variant="ghost" onClick={() => confirm('Delete this quiz?') && remove.mutate()}>
            <Trash2 className="size-4" /> Delete
          </Button>
        </div>
      </Card>
      {attempts.data && attempts.data.items.length > 0 && (
        <Card>
          <div className="border-b border-slate-100 px-5 py-3 text-sm font-semibold">Attempts</div>
          <ul className="divide-y divide-slate-100">
            {attempts.data.items.map((a) => (
              <li key={a._id}>
                <Link href={`/quizzes/attempts/${a._id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50">
                  <span>{formatDateTime(a.submittedAt ?? a.startedAt)}</span>
                  {a.status === 'in_progress' ? <Badge tone="amber">In progress</Badge> : <span className="font-medium">{a.result?.score}/{a.result?.maxScore} · {a.result?.accuracy ?? 0}%</span>}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
