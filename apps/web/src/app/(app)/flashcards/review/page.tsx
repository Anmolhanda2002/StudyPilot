'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, PartyPopper } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Button, EmptyState, ErrorAlert, LinkButton, Loading, ProgressBar } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import type { ReviewQueue } from '@/lib/types';
import type { FlashcardRating } from '@asp/shared';

function ReviewInner() {
  const deck = useSearchParams().get('deck') ?? '';
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['flashcard-review', deck], queryFn: () => api.get<ReviewQueue>('/flashcards/review', { deck, limit: 50 }), staleTime: Infinity });
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const shownAt = useRef(Date.now());

  const card = q.data?.cards[index];
  useEffect(() => {
    shownAt.current = Date.now();
  }, [index]);

  const rate = useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: FlashcardRating }) => api.post(`/flashcards/${id}/review`, { rating, responseTimeMs: Math.min(3_600_000, Date.now() - shownAt.current) }),
    onSuccess: () => {
      setReviewed((r) => r + 1);
      setFlipped(false);
      setIndex((i) => i + 1);
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card || rate.isPending) return;
      if (e.key === ' ') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && ['1', '2', '3'].includes(e.key)) {
        rate.mutate({ id: card._id, rating: (['difficult', 'medium', 'easy'] as const)[Number(e.key) - 1]! });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, flipped, rate]);

  useEffect(
    () => () => {
      qc.invalidateQueries({ queryKey: ['flashcard-decks'] });
      qc.invalidateQueries({ queryKey: ['flashcards'] });
      qc.invalidateQueries({ queryKey: ['flashcard-stats'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.removeQueries({ queryKey: ['flashcard-review'] });
    },
    [qc],
  );

  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorAlert error={q.error} onRetry={() => q.refetch()} />;
  const total = q.data.cards.length;

  if (!card) {
    return (
      <EmptyState
        icon={<PartyPopper className="size-8 text-indigo-500" />}
        title={reviewed ? `Session complete: ${reviewed} card${reviewed === 1 ? '' : 's'} reviewed` : 'Nothing due right now'}
        description={q.data.totalDue > total ? 'More cards are due. Start another session to continue.' : 'Come back later; cards reappear when they’re due.'}
        action={
          <div className="flex gap-2">
            {q.data.totalDue > total && <Button onClick={() => { setIndex(0); setReviewed(0); q.refetch(); }}>Continue</Button>}
            <LinkButton href="/flashcards" variant="secondary">Back to flashcards</LinkButton>
          </div>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/flashcards" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="size-4" /> {deck || 'All decks'}
        </Link>
        <span className="text-sm text-slate-500">
          {index + 1} / {total}
        </span>
      </div>
      <ProgressBar value={(index / total) * 100} className="mb-6" />
      <button className="flip-card block h-80 w-full" onClick={() => setFlipped((f) => !f)} aria-label={flipped ? 'Show question' : 'Show answer'}>
        <div className={clsx('flip-inner relative h-full w-full', flipped && 'flipped')}>
          <div className="flip-face absolute inset-0 flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            <span className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-400">{card.deck}</span>
            <p className="text-center text-xl font-medium text-slate-900">{card.front}</p>
            <span className="mt-6 text-xs text-slate-400">Click or press Space to reveal</span>
          </div>
          <div className="flip-face flip-back absolute inset-0 flex flex-col items-center justify-center overflow-y-auto rounded-2xl border border-indigo-200 bg-indigo-50 p-8 shadow-sm">
            <p className="text-center text-lg text-slate-900">{card.back}</p>
            {card.explanation && <p className="mt-4 text-center text-sm text-slate-600">{card.explanation}</p>}
          </div>
        </div>
      </button>
      <div className={clsx('mt-6 grid grid-cols-3 gap-3 transition', !flipped && 'pointer-events-none opacity-40')} aria-hidden={!flipped}>
        {(
          [
            ['difficult', 'Difficult', 'bg-red-600 hover:bg-red-700', '1'],
            ['medium', 'Medium', 'bg-amber-500 hover:bg-amber-600', '2'],
            ['easy', 'Easy', 'bg-emerald-600 hover:bg-emerald-700', '3'],
          ] as const
        ).map(([rating, label, cls, key]) => (
          <button
            key={rating}
            disabled={!flipped || rate.isPending}
            onClick={() => rate.mutate({ id: card._id, rating })}
            className={clsx('rounded-xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-60', cls)}
          >
            {label} <span className="ml-1 text-xs opacity-70">({key})</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ReviewInner />
    </Suspense>
  );
}
