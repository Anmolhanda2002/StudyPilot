'use client';

import clsx from 'clsx';
import { Check, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Markdown } from './markdown';

export interface QuestionLike {
  _id: string;
  type: string;
  stem: string;
  options: { key: string; text: string }[];
  multipleCorrect?: boolean;
  correctOptionKeys?: string[];
  explanation?: string | null;
  marks?: number;
  negativeMarks?: number;
  topic?: string | null;
}

/** One question; interactive while attempting, annotated after submission (review mode). */
export function QuestionCard({
  q,
  number,
  selected,
  onChange,
  review,
}: {
  q: QuestionLike;
  number: number;
  selected: string[];
  onChange?: (keys: string[]) => void;
  review?: boolean;
}) {
  const multi = q.multipleCorrect ?? q.type === 'mcq_multiple';
  const correct = new Set(q.correctOptionKeys ?? []);
  const pick = (key: string) => {
    if (!onChange || review) return;
    if (multi) onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key].sort());
    else onChange(selected[0] === key ? [] : [key]);
  };

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="font-semibold text-slate-700">Question {number}</span>
        {multi && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">Select all that apply</span>}
        {q.marks !== undefined && (
          <span>
            +{q.marks}
            {q.negativeMarks ? ` / −${q.negativeMarks}` : ''}
          </span>
        )}
        {q.topic && <span>· {q.topic}</span>}
      </div>
      <div className="text-base text-slate-900">
        <Markdown>{q.stem}</Markdown>
      </div>
      <div className="mt-4 space-y-2" role={multi ? 'group' : 'radiogroup'}>
        {q.options.map((o) => {
          const isSel = selected.includes(o.key);
          const isCorrect = review && correct.has(o.key);
          const isWrong = review && isSel && !correct.has(o.key);
          return (
            <button
              key={o.key}
              type="button"
              role={multi ? 'checkbox' : 'radio'}
              aria-checked={isSel}
              disabled={review}
              onClick={() => pick(o.key)}
              className={clsx(
                'flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm transition',
                isCorrect
                  ? 'border-emerald-300 bg-emerald-50'
                  : isWrong
                    ? 'border-red-300 bg-red-50'
                    : isSel
                      ? 'border-indigo-400 bg-indigo-50'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                review && 'cursor-default',
              )}
            >
              <span
                className={clsx(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  multi && 'rounded-md',
                  isSel ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600',
                )}
              >
                {o.key}
              </span>
              <span className="flex-1 pt-0.5 text-slate-800">{o.text}</span>
              {isCorrect && <Check className="size-5 text-emerald-600" />}
              {isWrong && <X className="size-5 text-red-600" />}
            </button>
          );
        })}
      </div>
      {review && q.explanation && (
        <div className="mt-4 rounded-lg bg-slate-50 p-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Explanation</p>
          <Markdown>{q.explanation}</Markdown>
        </div>
      )}
    </div>
  );
}

/** Seconds remaining until `expiresAt`, corrected for clock skew using the server's time. */
export function useCountdown(expiresAt: string | null | undefined, serverTime?: string) {
  const [skew] = useState(() => (serverTime ? new Date(serverTime).getTime() - Date.now() : 0));
  const compute = () => (expiresAt ? Math.max(0, Math.round((new Date(expiresAt).getTime() - (Date.now() + skew)) / 1000)) : null);
  const [left, setLeft] = useState<number | null>(compute);
  useEffect(() => {
    if (!expiresAt) return;
    setLeft(compute());
    const t = setInterval(() => setLeft(compute()), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt]);
  return left;
}
