'use client';

import type { MockExam, QuestionBank } from '@asp/shared';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { RequirePermission } from '@/components/guard';
import { Alert, Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, Select, StatusBadge, Toolbar, fmtDate, useToast } from '@/components/ui';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useApiMutation, useList, useOptions } from '@/lib/hooks';
import type { ExaminationRow } from '@/lib/types';

export default function MockExamsPage() {
  return (
    <RequirePermission anyOf={['mock-exams:manage']}>
      <MockExams />
    </RequirePermission>
  );
}

type ExamListRow = Omit<MockExam, 'sections'> & { sections?: { name: string }[] };

function MockExams() {
  const router = useRouter();
  const list = useList<ExamListRow>('mock-exams', '/mock-exams/manage');
  const [auto, setAuto] = useState(false);

  return (
    <>
      <PageHeader
        title="Mock exams"
        description="Timed, full-length tests built from approved questions."
        actions={
          <>
            <Button variant="secondary" onClick={() => setAuto(true)}>
              <Sparkles className="h-4 w-4" /> Auto-build
            </Button>
            <Button onClick={() => router.push('/mock-exams/new')}>
              <Plus className="h-4 w-4" /> New mock exam
            </Button>
          </>
        }
      />
      <Card padded={false}>
        <Toolbar>
          <Input className="w-64" placeholder="Search exams" onChange={(e) => list.setFilter('search', e.target.value)} />
          <Select className="w-36" value={String(list.filters.status ?? '')} onChange={(e) => list.setFilter('status', e.target.value)}>
            <option value="">Any status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </Select>
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(x) => x._id}
          onRowClick={(x) => router.push(`/mock-exams/${x._id}`)}
          columns={[
            { key: 'title', header: 'Exam', cell: (x) => <span className="font-medium text-slate-900">{x.title}</span> },
            { key: 'sections', header: 'Sections', cell: (x) => x.sections?.map((s) => s.name).join(', ') || '—' },
            { key: 'marks', header: 'Marks', cell: (x) => x.totalMarks, className: 'text-right' },
            { key: 'dur', header: 'Duration', cell: (x) => `${x.durationMinutes} min`, className: 'text-right' },
            { key: 'att', header: 'Max attempts', cell: (x) => x.maxAttempts, className: 'text-right' },
            {
              key: 'window',
              header: 'Availability',
              cell: (x) => (x.availableFrom || x.availableUntil ? `${fmtDate(x.availableFrom)} → ${fmtDate(x.availableUntil)}` : 'Always'),
            },
            { key: 'status', header: 'Status', cell: (x) => <StatusBadge status={x.status} /> },
            {
              key: 'a',
              header: '',
              className: 'text-right',
              cell: (x) => (
                <Link href={`/mock-exams/${x._id}?tab=analytics`} onClick={(e) => e.stopPropagation()} className="text-xs text-brand-700 hover:underline">
                  Analytics
                </Link>
              ),
            },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {auto && <AutoBuild onClose={() => setAuto(false)} onBuilt={(id) => router.push(`/mock-exams/${id}`)} />}
    </>
  );
}

interface AutoSection {
  name: string;
  bank: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed';
  count: string;
  marksPerQuestion: string;
  negativeMarksPerQuestion: string;
}

function AutoBuild({ onClose, onBuilt }: { onClose: () => void; onBuilt: (id: string) => void }) {
  const toast = useToast();
  const banks = useOptions<QuestionBank>('banks', '/question-banks');
  const exams = useOptions<ExaminationRow>('examinations', '/examinations', { includeInactive: 'true' });
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState('60');
  const [examination, setExamination] = useState('');
  const [sections, setSections] = useState<AutoSection[]>([{ name: 'Section A', bank: '', difficulty: 'mixed', count: '20', marksPerQuestion: '4', negativeMarksPerQuestion: '1' }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const build = useApiMutation((body: object) => api.post<{ _id: string }>('/mock-exams/auto-build', body), ['mock-exams']);
  const upd = (i: number, k: keyof AutoSection, v: string) => setSections((s) => s.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    try {
      const exam = await build.mutateAsync({
        title,
        durationMinutes: Number(duration),
        ...(examination ? { examination } : {}),
        sections: sections.map((s) => ({
          name: s.name,
          ...(s.bank ? { bank: s.bank } : {}),
          difficulty: s.difficulty,
          count: Number(s.count),
          marksPerQuestion: Number(s.marksPerQuestion),
          negativeMarksPerQuestion: Number(s.negativeMarksPerQuestion),
        })),
      });
      toast.success('Draft exam built — review it before publishing');
      onBuilt(exam._id);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="Auto-build a mock exam"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="auto-form" loading={build.isPending}>
            Build draft
          </Button>
        </>
      }
    >
      <form id="auto-form" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500">Questions are sampled at random from approved questions matching each section’s filters.</p>
        {error && <Alert>{errors.sections ?? error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Title" error={errors.title} className="sm:col-span-2">
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Duration (min)" error={errors.durationMinutes}>
            <Input type="number" min={1} required value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
          <Field label="Examination" className="sm:col-span-3">
            <Select value={examination} onChange={(e) => setExamination(e.target.value)}>
              <option value="">None</option>
              {exams.data?.map((x) => (
                <option key={x._id} value={x._id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {sections.map((s, i) => (
          <div key={i} className="grid gap-2 rounded-md border border-slate-200 p-3 sm:grid-cols-6">
            <Field label="Section" className="sm:col-span-2">
              <Input required value={s.name} onChange={(e) => upd(i, 'name', e.target.value)} />
            </Field>
            <Field label="Bank" className="sm:col-span-2">
              <Select value={s.bank} onChange={(e) => upd(i, 'bank', e.target.value)}>
                <option value="">Any bank</option>
                {banks.data?.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.questionCount})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Difficulty" className="sm:col-span-2">
              <Select value={s.difficulty} onChange={(e) => upd(i, 'difficulty', e.target.value)}>
                <option value="mixed">Mixed</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>
            </Field>
            <Field label="Questions" className="sm:col-span-2">
              <Input type="number" min={1} max={200} value={s.count} onChange={(e) => upd(i, 'count', e.target.value)} />
            </Field>
            <Field label="Marks each" className="sm:col-span-2">
              <Input type="number" min={0} step="0.25" value={s.marksPerQuestion} onChange={(e) => upd(i, 'marksPerQuestion', e.target.value)} />
            </Field>
            <Field label="Negative" className="sm:col-span-1">
              <Input type="number" min={0} step="0.25" value={s.negativeMarksPerQuestion} onChange={(e) => upd(i, 'negativeMarksPerQuestion', e.target.value)} />
            </Field>
            <div className="flex items-end justify-end sm:col-span-1">
              {sections.length > 1 && (
                <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setSections((x) => x.filter((_, j) => j !== i))} aria-label="Remove section">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSections((x) => [...x, { name: `Section ${String.fromCharCode(65 + x.length)}`, bank: '', difficulty: 'mixed', count: '20', marksPerQuestion: '4', negativeMarksPerQuestion: '1' }])}
        >
          <Plus className="h-3.5 w-3.5" /> Add section
        </Button>
      </form>
    </Modal>
  );
}
