'use client';

import clsx from 'clsx';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BarsChart } from '@/components/charts';
import { ExamBuilder, type ManagedExam } from '@/components/exam-builder';
import { RequirePermission } from '@/components/guard';
import { Card, DataTable, ErrorState, PageHeader, Spinner, Stat, fmtPct } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import type { ExamAnalytics } from '@/lib/types';

export default function MockExamPage() {
  return (
    <RequirePermission anyOf={['mock-exams:manage']}>
      <MockExamView />
    </RequirePermission>
  );
}

function MockExamView() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<'builder' | 'analytics'>('builder');
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'analytics') setTab('analytics');
  }, []);
  const exam = useGet<ManagedExam>(['mock-exam', id], `/mock-exams/manage/${id}`);

  if (exam.isLoading) return <Spinner />;
  if (exam.error || !exam.data) return <ErrorState error={exam.error} onRetry={() => void exam.refetch()} />;

  return (
    <>
      <Link href="/mock-exams" className="mb-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" /> Mock exams
      </Link>
      <PageHeader title={exam.data.title} />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {(['builder', 'analytics'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={clsx('-mb-px border-b-2 px-3 py-2 text-sm font-medium capitalize', tab === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'builder' ? <ExamBuilder key={exam.dataUpdatedAt} exam={exam.data} /> : <Analytics id={id} />}
    </>
  );
}

function Analytics({ id }: { id: string }) {
  const q = useGet<ExamAnalytics>(['mock-exam', id, 'analytics'], `/mock-exams/manage/${id}/analytics`);
  if (q.isLoading) return <Spinner />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d.attempts) return <Card>No submitted attempts yet. Analytics appear once students finish the exam.</Card>;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Attempts" value={d.attempts} />
        <Stat label="Students" value={d.uniqueStudents} />
        <Stat label="Average" value={d.averageScore} sub={`of ${d.exam.totalMarks}`} />
        <Stat label="Median" value={d.medianScore} />
        <Stat label="Highest" value={d.highestScore} />
        <Stat label="Pass rate" value={fmtPct(d.passRate)} sub={d.exam.passingMarks != null ? `pass mark ${d.exam.passingMarks}` : 'no pass mark'} />
      </div>
      <Card title="Score distribution">
        <BarsChart data={d.distribution.map((b) => ({ range: `${b.from}–${b.to}`, count: b.count }))} x="range" series={[{ key: 'count', label: 'Students' }]} />
      </Card>
      <Card title="Item analysis" padded={false}>
        <DataTable
          rows={[...d.questions].sort((a, b) => (a.correctRate ?? 101) - (b.correctRate ?? 101))}
          rowKey={(r) => r.question}
          columns={[
            { key: 'stem', header: 'Question', cell: (r) => <div className="max-w-xl truncate">{r.stem}</div> },
            { key: 'topic', header: 'Topic', cell: (r) => r.topic ?? '—' },
            { key: 'att', header: 'Attempted', cell: (r) => r.attempted, className: 'text-right' },
            {
              key: 'rate',
              header: 'Correct',
              className: 'text-right',
              cell: (r) => (
                <span className={clsx('font-medium', r.correctRate == null ? 'text-slate-400' : r.correctRate < 30 ? 'text-red-600' : r.correctRate > 85 ? 'text-emerald-600' : 'text-slate-700')}>
                  {fmtPct(r.correctRate)}
                </span>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
