'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Play } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Markdown } from '@/components/markdown';
import { Badge, Button, Card, CardHeader, ErrorAlert, Loading, Stat } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { ExamAttemptView, ExamOverview } from '@/lib/types';

export default function ExamOverviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const q = useQuery({ queryKey: ['mock-exam', id], queryFn: () => api.get<ExamOverview>(`/mock-exams/${id}`) });
  const start = useMutation({
    mutationFn: () => api.post<ExamAttemptView>(`/mock-exams/${id}/attempts`),
    onSuccess: (v) => router.push(`/exams/attempts/${v.attempt._id}`),
  });

  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorAlert error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  const inProgress = e.attempts.find((a) => a.status === 'in_progress');
  const notOpen = e.availableFrom && new Date(e.availableFrom) > new Date();
  const canStart = !!inProgress || (e.attemptsRemaining > 0 && !notOpen);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/exams" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Mock exams
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{e.title}</h1>
        {e.examination && <p className="mt-1 text-sm text-slate-500">{e.examination.name}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Duration" value={`${e.durationMinutes} min`} />
        <Stat label="Questions" value={e.questionCount} />
        <Stat label="Total marks" value={e.totalMarks} hint={e.passingMarks !== null ? `Pass: ${e.passingMarks}` : undefined} />
        <Stat label="Attempts left" value={e.attemptsRemaining} hint={`of ${e.maxAttempts}`} />
      </div>
      <Card>
        <CardHeader title="Sections" />
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-2">Section</th>
              <th className="px-5 py-2">Questions</th>
              <th className="px-5 py-2">Marks each</th>
              <th className="px-5 py-2">Negative</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {e.sections.map((s) => (
              <tr key={s._id}>
                <td className="px-5 py-2 font-medium">{s.name}</td>
                <td className="px-5 py-2">{s.questionCount}</td>
                <td className="px-5 py-2">+{s.marksPerQuestion}</td>
                <td className="px-5 py-2">{s.negativeMarksPerQuestion ? `−${s.negativeMarksPerQuestion}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card>
        <CardHeader title="Instructions" />
        <div className="space-y-4 p-5">
          {e.instructions ? <Markdown>{e.instructions}</Markdown> : e.description ? <p className="text-sm text-slate-700">{e.description}</p> : null}
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>The timer starts when you begin and keeps running if you leave; the exam is submitted automatically when time is up.</li>
            <li>Answers are saved as you go. You can mark questions for review and come back to them.</li>
            {e.availableUntil && <li>The exam closes at {formatDateTime(e.availableUntil)}.</li>}
            {!e.showResultsImmediately && <li>Results are published after the exam closes.</li>}
          </ul>
          {!inProgress && canStart && (
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={agreed} onChange={(ev) => setAgreed(ev.target.checked)} className="rounded border-slate-300 text-indigo-600" />
              I have read the instructions and I’m ready to begin.
            </label>
          )}
          <ErrorAlert error={start.error} />
          {notOpen && !inProgress && <p className="text-sm text-amber-700">This exam opens {formatDateTime(e.availableFrom)}.</p>}
          {!canStart && !notOpen && <p className="text-sm text-slate-500">You have used all attempts for this exam.</p>}
          <Button onClick={() => start.mutate()} loading={start.isPending} disabled={!canStart || (!inProgress && !agreed)}>
            <Play className="size-4" /> {inProgress ? 'Resume exam' : 'Start exam'}
          </Button>
        </div>
      </Card>
      {e.attempts.length > 0 && (
        <Card>
          <CardHeader title="Your attempts" />
          <ul className="divide-y divide-slate-100">
            {e.attempts.map((a) => (
              <li key={a._id}>
                <Link href={`/exams/attempts/${a._id}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50">
                  <span>
                    Attempt {a.attemptNumber} · {formatDateTime(a.submittedAt ?? a.startedAt)}
                  </span>
                  {a.status === 'in_progress' ? <Badge tone="amber">In progress</Badge> : a.score !== null ? <span className="font-medium">{a.score}/{e.totalMarks}</span> : <Badge>Result pending</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
