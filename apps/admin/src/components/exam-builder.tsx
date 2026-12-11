'use client';

import type { Id, MockExam, PublishStatus, Question, QuestionBank } from '@asp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Checkbox, DataTable, Field, Input, Modal, Pagination, Select, StatusBadge, Textarea, Toolbar, useConfirm, useToast } from '@/components/ui';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useList, useOptions } from '@/lib/hooks';
import type { ExaminationRow } from '@/lib/types';

type PickedQuestion = Pick<Question, '_id' | 'stem' | 'type' | 'difficulty' | 'topic'>;

interface SectionDraft {
  name: string;
  questions: PickedQuestion[];
  marksPerQuestion: string;
  negativeMarksPerQuestion: string;
  sectionTimeLimitMinutes: string;
}

/** Exam as returned by GET /mock-exams/manage/:id (section questions populated). */
export type ManagedExam = Omit<MockExam, 'sections'> & {
  sections: { name: string; questions: PickedQuestion[]; marksPerQuestion: number; negativeMarksPerQuestion: number; sectionTimeLimitMinutes?: number | null }[];
};

const toLocal = (d: string | null | undefined) => (d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');

export function ExamBuilder({ exam }: { exam: ManagedExam | null }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const exams = useOptions<ExaminationRow>('examinations', '/examinations', { includeInactive: 'true' });
  const [form, setForm] = useState({
    title: exam?.title ?? '',
    description: exam?.description ?? '',
    instructions: exam?.instructions ?? '',
    examination: exam?.examination ?? '',
    durationMinutes: String(exam?.durationMinutes ?? 60),
    passingMarks: exam?.passingMarks != null ? String(exam.passingMarks) : '',
    maxAttempts: String(exam?.maxAttempts ?? 1),
    availableFrom: toLocal(exam?.availableFrom),
    availableUntil: toLocal(exam?.availableUntil),
    shuffleQuestions: exam?.shuffleQuestions ?? false,
    shuffleOptions: exam?.shuffleOptions ?? false,
    showResultsImmediately: exam?.showResultsImmediately ?? true,
    visibility: exam?.visibility ?? 'organization',
  });
  const [sections, setSections] = useState<SectionDraft[]>(
    exam?.sections.map((s) => ({
      name: s.name,
      questions: s.questions,
      marksPerQuestion: String(s.marksPerQuestion),
      negativeMarksPerQuestion: String(s.negativeMarksPerQuestion),
      sectionTimeLimitMinutes: s.sectionTimeLimitMinutes ? String(s.sectionTimeLimitMinutes) : '',
    })) ?? [{ name: 'Section A', questions: [], marksPerQuestion: '4', negativeMarksPerQuestion: '1', sectionTimeLimitMinutes: '' }],
  );
  const [picking, setPicking] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const updSection = (i: number, patch: Partial<SectionDraft>) => setSections((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const totalMarks = sections.reduce((sum, s) => sum + s.questions.length * (Number(s.marksPerQuestion) || 0), 0);
  const totalQuestions = sections.reduce((n, s) => n + s.questions.length, 0);

  function payload() {
    return {
      title: form.title,
      description: form.description || undefined,
      instructions: form.instructions || undefined,
      examination: form.examination || null,
      durationMinutes: Number(form.durationMinutes),
      passingMarks: form.passingMarks === '' ? null : Number(form.passingMarks),
      maxAttempts: Number(form.maxAttempts),
      availableFrom: form.availableFrom ? new Date(form.availableFrom).toISOString() : null,
      availableUntil: form.availableUntil ? new Date(form.availableUntil).toISOString() : null,
      shuffleQuestions: form.shuffleQuestions,
      shuffleOptions: form.shuffleOptions,
      showResultsImmediately: form.showResultsImmediately,
      visibility: form.visibility,
      sections: sections.map((s) => ({
        name: s.name,
        questions: s.questions.map((q) => q._id),
        marksPerQuestion: Number(s.marksPerQuestion) || 0,
        negativeMarksPerQuestion: Number(s.negativeMarksPerQuestion) || 0,
        sectionTimeLimitMinutes: s.sectionTimeLimitMinutes ? Number(s.sectionTimeLimitMinutes) : null,
      })),
    };
  }

  async function save(status?: PublishStatus) {
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      const body = { ...payload(), ...(status ? { status } : {}) };
      if (exam) {
        await api.patch(`/mock-exams/${exam._id}`, body);
        toast.success(status === 'published' ? 'Exam published' : 'Exam saved');
        void qc.invalidateQueries({ queryKey: ['mock-exam', exam._id] });
      } else {
        const created = await api.post<{ _id: Id }>('/mock-exams', body);
        if (status === 'published') await api.patch(`/mock-exams/${created._id}`, { status });
        toast.success('Exam created');
        router.replace(`/mock-exams/${created._id}`);
      }
      void qc.invalidateQueries({ queryKey: ['mock-exams'] });
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: PublishStatus) {
    if (!exam) return;
    try {
      await api.patch(`/mock-exams/${exam._id}`, { status });
      toast.success(`Exam ${status}`);
      void qc.invalidateQueries({ queryKey: ['mock-exam', exam._id] });
      void qc.invalidateQueries({ queryKey: ['mock-exams'] });
    } catch (e) {
      toast.error(e);
    }
  }

  async function remove() {
    if (!exam) return;
    if (!(await confirm({ title: 'Delete exam?', message: 'The exam is archived and hidden from students. Past results are kept.', confirmLabel: 'Delete' }))) return;
    try {
      await api.delete(`/mock-exams/${exam._id}`);
      toast.success('Exam deleted');
      void qc.invalidateQueries({ queryKey: ['mock-exams'] });
      router.push('/mock-exams');
    } catch (e) {
      toast.error(e);
    }
  }

  const sectionError = (i: number, k: string) => errors[`sections.${i}.${k}`];

  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          {exam && <StatusBadge status={exam.status} />}
          <span>
            <b className="text-slate-900">{totalQuestions}</b> questions
          </span>
          <span>
            <b className="text-slate-900">{totalMarks}</b> marks
          </span>
          <span>
            <b className="text-slate-900">{form.durationMinutes || 0}</b> min
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {exam && exam.status === 'published' && (
            <Button variant="secondary" onClick={() => void setStatus('archived')}>
              Archive
            </Button>
          )}
          {exam && exam.status !== 'draft' && (
            <Button variant="secondary" onClick={() => void setStatus('draft')}>
              Move to draft
            </Button>
          )}
          {exam && (
            <Button variant="danger" onClick={() => void remove()}>
              Delete
            </Button>
          )}
          <Button variant="secondary" loading={busy} onClick={() => void save()}>
            Save
          </Button>
          {(!exam || exam.status !== 'published') && (
            <Button loading={busy} disabled={!totalQuestions} onClick={() => void save('published')}>
              Save & publish
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" error={errors.title} className="sm:col-span-2">
                <Input required value={form.title} onChange={set('title')} />
              </Field>
              <Field label="Description" error={errors.description} className="sm:col-span-2">
                <Textarea rows={2} value={form.description} onChange={set('description')} />
              </Field>
              <Field label="Instructions for students" error={errors.instructions} className="sm:col-span-2">
                <Textarea rows={4} value={form.instructions} onChange={set('instructions')} placeholder="Shown before the exam starts" />
              </Field>
            </div>
          </Card>
          {sections.map((s, i) => (
            <Card
              key={i}
              title={
                <span className="flex items-center gap-2">
                  Section {i + 1}
                  <Badge>{s.questions.length} questions</Badge>
                </span>
              }
              actions={
                sections.length > 1 && (
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setSections((x) => x.filter((_, j) => j !== i))}>
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </Button>
                )
              }
            >
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Name" error={sectionError(i, 'name')} className="sm:col-span-4">
                  <Input value={s.name} onChange={(e) => updSection(i, { name: e.target.value })} />
                </Field>
                <Field label="Marks / question" error={sectionError(i, 'marksPerQuestion')}>
                  <Input type="number" min={0} step="0.25" value={s.marksPerQuestion} onChange={(e) => updSection(i, { marksPerQuestion: e.target.value })} />
                </Field>
                <Field label="Negative / wrong" error={sectionError(i, 'negativeMarksPerQuestion')}>
                  <Input type="number" min={0} step="0.25" value={s.negativeMarksPerQuestion} onChange={(e) => updSection(i, { negativeMarksPerQuestion: e.target.value })} />
                </Field>
                <Field label="Section time (min)" hint="Optional" error={sectionError(i, 'sectionTimeLimitMinutes')}>
                  <Input type="number" min={1} value={s.sectionTimeLimitMinutes} onChange={(e) => updSection(i, { sectionTimeLimitMinutes: e.target.value })} />
                </Field>
                <div className="flex items-end">
                  <Button variant="secondary" className="w-full" onClick={() => setPicking(i)}>
                    <Plus className="h-4 w-4" /> Add questions
                  </Button>
                </div>
              </div>
              {sectionError(i, 'questions') && <div className="mt-2 text-xs text-red-600">{sectionError(i, 'questions')}</div>}
              {s.questions.length > 0 && (
                <ol className="mt-3 divide-y divide-slate-100 rounded-md border border-slate-200">
                  {s.questions.map((q, qi) => (
                    <li key={q._id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                      <span className="w-6 text-xs text-slate-400">{qi + 1}.</span>
                      <span className="min-w-0 flex-1 truncate">{q.stem}</span>
                      {q.topic && <Badge tone="blue">{q.topic}</Badge>}
                      <Badge>{q.difficulty}</Badge>
                      <button
                        type="button"
                        disabled={qi === 0}
                        className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        onClick={() => {
                          const qs = [...s.questions];
                          [qs[qi - 1], qs[qi]] = [qs[qi]!, qs[qi - 1]!];
                          updSection(i, { questions: qs });
                        }}
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={qi === s.questions.length - 1}
                        className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        onClick={() => {
                          const qs = [...s.questions];
                          [qs[qi + 1], qs[qi]] = [qs[qi]!, qs[qi + 1]!];
                          updSection(i, { questions: qs });
                        }}
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" className="p-0.5 text-slate-400 hover:text-red-600" onClick={() => updSection(i, { questions: s.questions.filter((x) => x._id !== q._id) })} aria-label="Remove question">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          ))}
          <Button
            variant="secondary"
            onClick={() => setSections((x) => [...x, { name: `Section ${String.fromCharCode(65 + x.length)}`, questions: [], marksPerQuestion: '4', negativeMarksPerQuestion: '1', sectionTimeLimitMinutes: '' }])}
          >
            <Plus className="h-4 w-4" /> Add section
          </Button>
        </div>
        <div className="space-y-4">
          <Card title="Timing & rules">
            <div className="grid gap-3">
              <Field label="Duration (minutes)" error={errors.durationMinutes}>
                <Input type="number" min={1} max={600} value={form.durationMinutes} onChange={set('durationMinutes')} />
              </Field>
              <Field label="Passing marks" hint={`Out of ${totalMarks}`} error={errors.passingMarks}>
                <Input type="number" min={0} value={form.passingMarks} onChange={set('passingMarks')} />
              </Field>
              <Field label="Attempts per student" error={errors.maxAttempts}>
                <Input type="number" min={1} max={50} value={form.maxAttempts} onChange={set('maxAttempts')} />
              </Field>
              <Field label="Available from" error={errors.availableFrom}>
                <Input type="datetime-local" value={form.availableFrom} onChange={set('availableFrom')} />
              </Field>
              <Field label="Available until" error={errors.availableUntil}>
                <Input type="datetime-local" value={form.availableUntil} onChange={set('availableUntil')} />
              </Field>
            </div>
          </Card>
          <Card title="Settings">
            <div className="grid gap-3">
              <Field label="Examination">
                <Select value={form.examination} onChange={set('examination')}>
                  <option value="">None</option>
                  {exams.data?.map((x) => (
                    <option key={x._id} value={x._id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Visibility" error={errors.visibility}>
                <Select value={form.visibility} onChange={set('visibility')}>
                  <option value="organization">My organization</option>
                  <option value="public">All students</option>
                </Select>
              </Field>
              <Checkbox label="Shuffle question order" checked={form.shuffleQuestions} onChange={(v) => setForm((f) => ({ ...f, shuffleQuestions: v }))} />
              <Checkbox label="Shuffle options" checked={form.shuffleOptions} onChange={(v) => setForm((f) => ({ ...f, shuffleOptions: v }))} />
              <Checkbox label="Show results immediately" checked={form.showResultsImmediately} onChange={(v) => setForm((f) => ({ ...f, showResultsImmediately: v }))} />
            </div>
          </Card>
        </div>
      </div>
      {picking !== null && (
        <QuestionPicker
          already={new Set(sections.flatMap((s) => s.questions.map((q) => q._id)))}
          onClose={() => setPicking(null)}
          onAdd={(qs) => {
            updSection(picking, { questions: [...sections[picking]!.questions, ...qs] });
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

function QuestionPicker({ already, onClose, onAdd }: { already: Set<Id>; onClose: () => void; onAdd: (qs: PickedQuestion[]) => void }) {
  const list = useList<Question>('questions', '/questions', { status: 'approved' }, { limit: 25 });
  const banks = useOptions<QuestionBank>('banks', '/question-banks');
  const [selected, setSelected] = useState<Map<Id, PickedQuestion>>(new Map());
  const toggle = (q: Question) =>
    setSelected((m) => {
      const n = new Map(m);
      if (n.has(q._id)) n.delete(q._id);
      else n.set(q._id, { _id: q._id, stem: q.stem, type: q.type, difficulty: q.difficulty, ...(q.topic ? { topic: q.topic } : {}) });
      return n;
    });
  const pageRows = list.items?.filter((q) => !already.has(q._id)) ?? [];

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="Add approved questions"
      footer={
        <>
          <span className="mr-auto self-center text-sm text-slate-500">{selected.size} selected</span>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!selected.size} onClick={() => onAdd([...selected.values()])}>
            Add {selected.size || ''} questions
          </Button>
        </>
      }
    >
      <div className="-mx-5 -my-4">
        <Toolbar>
          <Input className="w-56" placeholder="Search" onChange={(e) => list.setFilter('search', e.target.value)} />
          <Select className="w-44" onChange={(e) => list.setFilter('bank', e.target.value)}>
            <option value="">All banks</option>
            {banks.data?.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name}
              </option>
            ))}
          </Select>
          <Select className="w-32" onChange={(e) => list.setFilter('difficulty', e.target.value)}>
            <option value="">Difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
          <Input className="w-36" placeholder="Topic" onChange={(e) => list.setFilter('topic', e.target.value)} />
          <Button size="sm" variant="ghost" onClick={() => pageRows.forEach((q) => !selected.has(q._id) && toggle(q))}>
            Select page
          </Button>
        </Toolbar>
        <DataTable
          rows={pageRows}
          loading={list.isFetching}
          error={list.error}
          rowKey={(q) => q._id}
          onRowClick={toggle}
          empty={<div className="py-10 text-center text-sm text-slate-500">No approved questions match. Approve questions in the review queue first.</div>}
          columns={[
            { key: 'sel', header: '', className: 'w-8', cell: (q) => <input type="checkbox" readOnly checked={selected.has(q._id)} className="h-4 w-4" /> },
            { key: 'stem', header: 'Question', cell: (q) => <div className="max-w-2xl truncate">{q.stem}</div> },
            { key: 'topic', header: 'Topic', cell: (q) => q.topic ?? '—' },
            { key: 'diff', header: 'Difficulty', cell: (q) => q.difficulty },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </div>
    </Modal>
  );
}
