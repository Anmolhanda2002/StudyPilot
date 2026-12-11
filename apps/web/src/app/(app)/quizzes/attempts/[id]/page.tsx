'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, ChevronLeft, ChevronRight, Clock, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { QuestionCard, useCountdown } from '@/components/question';
import { Button, Card, ErrorAlert, Loading, Modal, Stat } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatSeconds } from '@/lib/format';
import type { QuizAttemptView } from '@/lib/types';

export default function QuizAttemptPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['quiz-attempt', id], queryFn: () => api.get<QuizAttemptView>(`/quiz-attempts/${id}`) });
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorAlert error={q.error} onRetry={() => q.refetch()} />;
  return q.data.attempt.status === 'in_progress' ? <Runner view={q.data} /> : <Review view={q.data} />;
}

function Runner({ view }: { view: QuizAttemptView }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { attempt, questions } = view;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>(() => Object.fromEntries(attempt.answers.map((a) => [String(a.question), a.selectedOptionKeys])));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const dirty = useRef(new Set<string>());
  const left = useCountdown(attempt.expiresAt);

  const flush = useCallback(async () => {
    if (dirty.current.size === 0) return;
    const ids = [...dirty.current];
    dirty.current.clear();
    setSaveState('saving');
    try {
      await api.put(`/quiz-attempts/${attempt._id}/answers`, { answers: ids.map((qid) => ({ question: qid, selectedOptionKeys: answers[qid] ?? [] })) });
      setSaveState('saved');
    } catch {
      ids.forEach((x) => dirty.current.add(x));
      setSaveState('error');
    }
  }, [answers, attempt._id]);

  // Autosave shortly after each change.
  useEffect(() => {
    if (dirty.current.size === 0) return;
    const t = setTimeout(() => void flush(), 1200);
    return () => clearTimeout(t);
  }, [answers, flush]);

  const submit = useMutation({
    mutationFn: () => api.post<QuizAttemptView>(`/quiz-attempts/${attempt._id}/submit`, { answers: Object.entries(answers).map(([question, selectedOptionKeys]) => ({ question, selectedOptionKeys })) }),
    onSuccess: (v) => {
      qc.setQueryData(['quiz-attempt', attempt._id], v);
      qc.invalidateQueries({ queryKey: ['quizzes'] });
      qc.invalidateQueries({ queryKey: ['quiz-attempts'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  // Auto-submit when time runs out.
  const submitted = useRef(false);
  useEffect(() => {
    if (left === 0 && !submitted.current) {
      submitted.current = true;
      toast('Time is up: submitting your answers', 'error');
      submit.mutate();
    }
  }, [left, submit, toast]);

  const q = questions[index];
  const answeredCount = questions.filter((x) => (answers[x._id]?.length ?? 0) > 0).length;
  if (!q) return <ErrorAlert error={new Error('This quiz has no questions.')} />;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{attempt.title}</h1>
          <p className="text-xs text-slate-500">
            {answeredCount}/{questions.length} answered ·{' '}
            {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? <span className="text-red-600">Not saved, will retry</span> : 'All changes saved'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {left !== null && (
            <span className={clsx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-semibold', left < 60 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700')} aria-live="polite">
              <Clock className="size-4" /> {formatSeconds(left)}
            </span>
          )}
          <Button onClick={() => setConfirmOpen(true)}>Submit</Button>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_220px]">
        <Card className="p-6">
          <QuestionCard
            q={q}
            number={index + 1}
            selected={answers[q._id] ?? []}
            onChange={(keys) => {
              dirty.current.add(q._id);
              setAnswers((a) => ({ ...a, [q._id]: keys }));
            }}
          />
          <div className="mt-6 flex justify-between">
            <Button variant="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <ChevronLeft className="size-4" /> Previous
            </Button>
            {index < questions.length - 1 ? (
              <Button variant="secondary" onClick={() => setIndex(index + 1)}>
                Next <ChevronRight className="size-4" />
              </Button>
            ) : (
              <Button onClick={() => setConfirmOpen(true)}>Finish</Button>
            )}
          </div>
        </Card>
        <Card className="h-fit p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Questions</p>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((x, i) => (
              <button
                key={x._id}
                onClick={() => setIndex(i)}
                aria-label={`Question ${i + 1}`}
                aria-current={i === index}
                className={clsx(
                  'flex size-9 items-center justify-center rounded-md text-xs font-medium',
                  i === index && 'ring-2 ring-indigo-600 ring-offset-1',
                  (answers[x._id]?.length ?? 0) > 0 ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200',
                )}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </Card>
      </div>
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Submit quiz?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>Keep going</Button>
            <Button loading={submit.isPending} onClick={() => submit.mutate()}>Submit</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          You’ve answered {answeredCount} of {questions.length} questions. You can’t change answers after submitting.
        </p>
      </Modal>
    </div>
  );
}

function Review({ view }: { view: QuizAttemptView }) {
  const router = useRouter();
  const toast = useToast();
  const { attempt, questions } = view;
  const r = attempt.result;
  const byQ = new Map(attempt.answers.map((a) => [String(a.question), a]));
  const [filter, setFilter] = useState<'all' | 'incorrect'>('all');
  const retry = useMutation({
    mutationFn: () => api.post<QuizAttemptView>(`/quizzes/${attempt.quiz}/attempts`),
    onSuccess: (v) => router.push(`/quizzes/attempts/${v.attempt._id}`),
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const shown = questions.filter((q) => filter === 'all' || byQ.get(q._id)?.isCorrect !== true);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/quizzes/${attempt.quiz}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Back to quiz
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{attempt.title}: results</h1>
          {attempt.status === 'expired' && <p className="text-sm text-amber-700">Time ran out; answers saved before the deadline were graded.</p>}
        </div>
        <Button variant="secondary" onClick={() => retry.mutate()} loading={retry.isPending}>
          <RotateCcw className="size-4" /> Try again
        </Button>
      </div>
      {r && (
        <div className="grid gap-4 sm:grid-cols-4">
          <Stat label="Score" value={`${r.score ?? 0}/${r.maxScore ?? 0}`} />
          <Stat label="Accuracy" value={`${r.accuracy ?? 0}%`} />
          <Stat label="Correct / wrong" value={`${r.correct} / ${r.incorrect}`} hint={`${r.unattempted} skipped`} />
          <Stat label="Time" value={formatSeconds(r.timeSpentSeconds)} />
        </div>
      )}
      <div className="flex gap-2">
        <Button size="sm" variant={filter === 'all' ? 'primary' : 'secondary'} onClick={() => setFilter('all')}>All questions</Button>
        <Button size="sm" variant={filter === 'incorrect' ? 'primary' : 'secondary'} onClick={() => setFilter('incorrect')}>Incorrect & skipped</Button>
      </div>
      {shown.map((q) => (
        <Card key={q._id} className="p-6">
          <QuestionCard q={q} number={questions.indexOf(q) + 1} selected={byQ.get(q._id)?.selectedOptionKeys ?? []} review />
          {(byQ.get(q._id)?.selectedOptionKeys.length ?? 0) === 0 && <p className="mt-3 text-xs font-medium text-slate-500">Not answered</p>}
        </Card>
      ))}
      {shown.length === 0 && <p className="text-sm text-slate-500">Every answer was correct. 🎉</p>}
    </div>
  );
}
