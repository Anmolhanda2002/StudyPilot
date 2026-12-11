'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Clock, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Markdown } from '@/components/markdown';
import { QuestionCard, useCountdown } from '@/components/question';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorAlert, Loading, Modal, Stat } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatSeconds } from '@/lib/format';
import type { ExamAttemptView, ExamResultView } from '@/lib/types';

type AnswerState = { selectedOptionKeys: string[]; markedForReview: boolean; visited: boolean; timeSpentSeconds: number };

export default function ExamAttemptPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['exam-attempt', id], queryFn: () => api.get<ExamAttemptView>(`/exam-attempts/${id}`) });
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorAlert error={q.error} onRetry={() => q.refetch()} />;
  return q.data.attempt.status === 'in_progress' ? <Runner view={q.data} /> : <Result id={id} />;
}

function Runner({ view }: { view: ExamAttemptView }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { attempt, questions, sections } = view;
  const [index, setIndex] = useState(() => {
    const firstUnvisited = attempt.answers.findIndex((a) => !a.visited);
    return firstUnvisited > 0 ? firstUnvisited : 0;
  });
  const [answers, setAnswers] = useState<Record<string, AnswerState>>(() =>
    Object.fromEntries(attempt.answers.map((a) => [String(a.question), { selectedOptionKeys: a.selectedOptionKeys, markedForReview: a.markedForReview, visited: a.visited, timeSpentSeconds: a.timeSpentSeconds }])),
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const dirty = useRef(new Set<string>());
  const enteredAt = useRef(Date.now());
  const left = useCountdown(attempt.expiresAt, attempt.serverTime);
  const q = questions[index];

  const patch = useCallback((qid: string, change: Partial<AnswerState>) => {
    dirty.current.add(qid);
    setAnswers((a) => ({ ...a, [qid]: { ...(a[qid] ?? { selectedOptionKeys: [], markedForReview: false, visited: true, timeSpentSeconds: 0 }), ...change } }));
  }, []);

  // Mark visited and account time spent per question.
  useEffect(() => {
    if (!q) return;
    enteredAt.current = Date.now();
    if (!answers[q._id]?.visited) patch(q._id, { visited: true });
    return () => {
      const secs = Math.round((Date.now() - enteredAt.current) / 1000);
      if (secs > 0) {
        dirty.current.add(q._id);
        setAnswers((a) => {
          const cur = a[q._id];
          return cur ? { ...a, [q._id]: { ...cur, timeSpentSeconds: Math.min(36_000, cur.timeSpentSeconds + secs) } } : a;
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const payload = useCallback(
    (ids: string[]) => ids.map((qid) => ({ question: qid, ...answers[qid] })).filter((a) => a.selectedOptionKeys !== undefined),
    [answers],
  );

  const flush = useCallback(async () => {
    if (dirty.current.size === 0) return;
    const ids = [...dirty.current];
    dirty.current.clear();
    setSaveState('saving');
    try {
      await api.put(`/exam-attempts/${attempt._id}/answers`, { answers: payload(ids) });
      setSaveState('saved');
    } catch {
      ids.forEach((x) => dirty.current.add(x));
      setSaveState('error');
    }
  }, [attempt._id, payload]);

  useEffect(() => {
    if (dirty.current.size === 0) return;
    const t = setTimeout(() => void flush(), 1500);
    return () => clearTimeout(t);
  }, [answers, flush]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current.size) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const submit = useMutation({
    mutationFn: () => api.post<ExamAttemptView>(`/exam-attempts/${attempt._id}/submit`, { answers: payload(Object.keys(answers)) }),
    onSuccess: (v) => {
      dirty.current.clear();
      qc.setQueryData(['exam-attempt', attempt._id], v);
      qc.invalidateQueries({ queryKey: ['mock-exams'] });
      qc.invalidateQueries({ queryKey: ['mock-exam', attempt.mockExam] });
      qc.invalidateQueries({ queryKey: ['exam-attempts'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  const autoSubmitted = useRef(false);
  useEffect(() => {
    if (left === 0 && !autoSubmitted.current) {
      autoSubmitted.current = true;
      toast('Time is up: submitting your exam', 'error');
      submit.mutate();
    }
  }, [left, submit, toast]);

  const counts = useMemo(() => {
    let answered = 0;
    let marked = 0;
    let notVisited = 0;
    for (const x of questions) {
      const a = answers[x._id];
      if (a?.selectedOptionKeys.length) answered++;
      if (a?.markedForReview) marked++;
      if (!a?.visited) notVisited++;
    }
    return { answered, marked, notVisited, total: questions.length };
  }, [answers, questions]);

  if (!q) return <EmptyState title="This exam has no questions" />;
  const a = answers[q._id];
  const currentSection = sections.find((s) => String(s._id) === String(q.section));

  return (
    <div className="-mt-2">
      <div className="sticky top-16 z-20 -mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="min-w-0">
          <h1 className="truncate font-semibold text-slate-900">{attempt.title}</h1>
          <p className="text-xs text-slate-500">{saveState === 'saving' ? 'Saving…' : saveState === 'error' ? <span className="text-red-600">Offline, will retry saving</span> : 'All answers saved'}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={clsx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-semibold', (left ?? 0) < 300 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-800')} aria-live="polite" aria-label="Time remaining">
            <Clock className="size-4" /> {formatSeconds(left ?? 0)}
          </span>
          <Button onClick={() => void flush().then(() => setConfirmOpen(true))}>Submit exam</Button>
        </div>
      </div>

      {sections.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {sections.map((s) => {
            const first = questions.findIndex((x) => String(x.section) === String(s._id));
            return (
              <Button key={String(s._id)} size="sm" variant={String(currentSection?._id) === String(s._id) ? 'primary' : 'secondary'} onClick={() => first >= 0 && setIndex(first)}>
                {s.name}
              </Button>
            );
          })}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <Card className="p-6">
          {currentSection && <p className="mb-3 text-xs font-medium uppercase tracking-wide text-indigo-600">{currentSection.name}</p>}
          <QuestionCard q={q} number={q.index} selected={a?.selectedOptionKeys ?? []} onChange={(keys) => patch(q._id, { selectedOptionKeys: keys })} />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => patch(q._id, { markedForReview: !a?.markedForReview })}>
                <Bookmark className={clsx('size-4', a?.markedForReview && 'fill-violet-500 text-violet-500')} /> {a?.markedForReview ? 'Unmark' : 'Mark for review'}
              </Button>
              {!!a?.selectedOptionKeys.length && (
                <Button variant="ghost" onClick={() => patch(q._id, { selectedOptionKeys: [] })}>
                  Clear
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                <ChevronLeft className="size-4" /> Previous
              </Button>
              <Button disabled={index === questions.length - 1} onClick={() => setIndex(index + 1)}>
                Save & next <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </Card>
        <Card className="h-fit p-4 lg:sticky lg:top-36">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Question palette</p>
          <div className="grid grid-cols-6 gap-1.5">
            {questions.map((x, i) => {
              const st = answers[x._id];
              const answered = !!st?.selectedOptionKeys.length;
              return (
                <button
                  key={x._id}
                  onClick={() => setIndex(i)}
                  aria-label={`Question ${x.index}${answered ? ', answered' : ''}${st?.markedForReview ? ', marked for review' : ''}`}
                  className={clsx(
                    'relative flex size-9 items-center justify-center rounded-md text-xs font-semibold',
                    i === index && 'ring-2 ring-slate-900 ring-offset-1',
                    st?.markedForReview ? 'bg-violet-500 text-white' : answered ? 'bg-emerald-500 text-white' : st?.visited ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {x.index}
                  {st?.markedForReview && answered && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border border-white bg-emerald-400" />}
                </button>
              );
            })}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-600">
            <Legend className="bg-emerald-500" label={`Answered (${counts.answered})`} />
            <Legend className="bg-violet-500" label={`Marked (${counts.marked})`} />
            <Legend className="bg-red-100" label={`Not answered (${counts.total - counts.answered - counts.notVisited})`} />
            <Legend className="bg-slate-100" label={`Not visited (${counts.notVisited})`} />
          </div>
        </Card>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Submit exam?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>Return to exam</Button>
            <Button loading={submit.isPending} onClick={() => submit.mutate()}>Submit</Button>
          </>
        }
      >
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <dt className="text-slate-500">Answered</dt>
          <dd className="font-medium">{counts.answered}/{counts.total}</dd>
          <dt className="text-slate-500">Marked for review</dt>
          <dd className="font-medium">{counts.marked}</dd>
          <dt className="text-slate-500">Not visited</dt>
          <dd className="font-medium">{counts.notVisited}</dd>
          <dt className="text-slate-500">Time left</dt>
          <dd className="font-medium">{formatSeconds(left ?? 0)}</dd>
        </dl>
        <p className="mt-4 text-sm text-slate-600">You won’t be able to change your answers after submitting.</p>
      </Modal>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={clsx('size-3 rounded', className)} /> {label}
    </span>
  );
}

function Result({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['exam-result', id],
    queryFn: () => api.get<ExamResultView>(`/exam-attempts/${id}/result`),
    // AI suggestions are written asynchronously after submission.
    refetchInterval: (query) => (query.state.data?.attempt.result && !query.state.data.attempt.result.aiSuggestions && (query.state.dataUpdateCount ?? 0) < 6 ? 5000 : false),
  });
  const [reviewOpen, setReviewOpen] = useState(false);
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorAlert error={q.error} onRetry={() => q.refetch()} />;
  const { attempt, questions, rank } = q.data;
  const r = attempt.result;

  if (!r) {
    return (
      <EmptyState
        title="Submitted: results pending"
        description="Results for this exam will be published after it closes. You’ll get a notification."
        action={<Link href="/exams" className="text-sm font-medium text-indigo-600 hover:underline">Back to mock exams</Link>}
      />
    );
  }
  const byQ = new Map(attempt.answers.map((a) => [String(a.question), a]));
  const pct = r.maxScore ? Math.round(((r.score ?? 0) / r.maxScore) * 100) : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href={`/exams/${attempt.mockExam}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Exam overview
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{attempt.title}</h1>
          <p className="text-sm text-slate-500">
            Attempt {attempt.attemptNumber}
            {attempt.status === 'auto_submitted' ? ' · auto-submitted when time ran out' : ''}
          </p>
        </div>
        {r.passed !== null && <Badge tone={r.passed ? 'green' : 'red'} className="px-3 py-1 text-sm">{r.passed ? 'Passed' : 'Not passed'}</Badge>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Score" value={`${r.score ?? 0}/${r.maxScore ?? 0}`} hint={`${pct}%`} />
        <Stat label="Rank" value={rank ? `#${rank.position}` : '—'} hint={rank ? `of ${rank.outOf}` : undefined} icon={<Trophy className="size-4 text-amber-500" />} />
        <Stat label="Percentile" value={rank ? `${rank.percentile}` : '—'} />
        <Stat label="Accuracy" value={`${r.accuracy ?? 0}%`} hint={`${r.correct} right · ${r.incorrect} wrong · ${r.unattempted} skipped`} />
        <Stat label="Time taken" value={formatSeconds(r.timeSpentSeconds)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Section-wise" />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={r.sectionScores.map((s) => ({ name: s.label, Score: s.score, Max: s.maxScore }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} width={32} />
                <Tooltip />
                <Bar dataKey="Max" fill="#e2e8f0" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Score" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="Topic-wise" />
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Topic</th>
                  <th className="px-4 py-2">Correct</th>
                  <th className="px-4 py-2">Wrong</th>
                  <th className="px-4 py-2">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {r.topicScores.map((t) => (
                  <tr key={t.key}>
                    <td className="px-4 py-2 font-medium">{t.label}</td>
                    <td className="px-4 py-2 text-emerald-700">{t.correct}</td>
                    <td className="px-4 py-2 text-red-700">{t.incorrect}</td>
                    <td className="px-4 py-2">
                      {t.score}/{t.maxScore}
                    </td>
                  </tr>
                ))}
                {r.topicScores.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-4 text-slate-500">No topic data for this exam.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Personalised suggestions" />
        <div className="p-5">{r.aiSuggestions ? <Markdown>{r.aiSuggestions}</Markdown> : <p className="text-sm text-slate-500">Preparing suggestions based on your performance…</p>}</div>
      </Card>

      <div>
        <Button variant="secondary" onClick={() => setReviewOpen(!reviewOpen)}>
          {reviewOpen ? 'Hide' : 'Review'} answers & explanations
        </Button>
      </div>
      {reviewOpen &&
        questions.map((x) => (
          <Card key={x._id} className="p-6">
            <QuestionCard q={x} number={x.index} selected={byQ.get(String(x._id))?.selectedOptionKeys ?? []} review />
          </Card>
        ))}
    </div>
  );
}
