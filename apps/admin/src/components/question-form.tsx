'use client';

import type { Difficulty, Question, QuestionBank, QuestionType } from '@asp/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Field, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { useApiMutation } from '@/lib/hooks';

const KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

interface Opt {
  key: string;
  text: string;
}

export function QuestionForm({ question, banks, defaultBank, onClose }: { question: Question | null; banks: QuestionBank[]; defaultBank?: string; onClose: () => void }) {
  const toast = useToast();
  const [type, setType] = useState<QuestionType>(question?.type ?? 'mcq_single');
  const [options, setOptions] = useState<Opt[]>(
    question?.options ?? [
      { key: 'A', text: '' },
      { key: 'B', text: '' },
      { key: 'C', text: '' },
      { key: 'D', text: '' },
    ],
  );
  const [correct, setCorrect] = useState<string[]>(question?.correctOptionKeys ?? []);
  const [form, setForm] = useState({
    bank: question?.bank ?? defaultBank ?? '',
    stem: question?.stem ?? '',
    explanation: question?.explanation ?? '',
    difficulty: (question?.difficulty ?? 'medium') as Difficulty,
    topic: question?.topic ?? '',
    tags: (question?.tags ?? []).join(', '),
    marks: String(question?.marks ?? 1),
    negativeMarks: String(question?.negativeMarks ?? 0),
    status: question && ['draft', 'pending_review', 'approved'].includes(question.status) ? question.status : 'pending_review',
    pyqExam: question?.pyq?.examName ?? '',
    pyqYear: question?.pyq?.year ? String(question.pyq.year) : '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation((body: object) => (question ? api.patch(`/questions/${question._id}`, body) : api.post('/questions', body)), ['questions', 'banks']);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function changeType(t: QuestionType) {
    setType(t);
    if (t === 'true_false') {
      setOptions([
        { key: 'A', text: 'True' },
        { key: 'B', text: 'False' },
      ]);
      setCorrect((c) => c.filter((k) => k === 'A' || k === 'B').slice(0, 1));
    } else if (t === 'mcq_single') {
      setCorrect((c) => c.slice(0, 1));
    }
  }

  function toggleCorrect(key: string) {
    if (type === 'mcq_multiple') setCorrect((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
    else setCorrect([key]);
  }

  function removeOption(i: number) {
    const next = options.filter((_, j) => j !== i).map((o, j) => ({ ...o, key: KEYS[j]! }));
    // Re-key the correct answers along with the options.
    const remap = new Map(options.filter((_, j) => j !== i).map((o, j) => [o.key, KEYS[j]!]));
    setCorrect((c) => c.flatMap((k) => (remap.has(k) ? [remap.get(k)!] : [])));
    setOptions(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    const pyq = form.pyqExam || form.pyqYear ? clean({ examName: form.pyqExam, year: form.pyqYear ? Number(form.pyqYear) : undefined }) : undefined;
    const body = clean({
      bank: form.bank || (question ? null : undefined),
      type,
      stem: form.stem,
      options: options.map((o) => ({ key: o.key, text: o.text.trim() })),
      correctOptionKeys: correct,
      explanation: form.explanation,
      difficulty: form.difficulty,
      topic: form.topic,
      tags: form.tags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
      marks: Number(form.marks),
      negativeMarks: Number(form.negativeMarks),
      status: form.status,
      ...(pyq ? { pyq, source: 'pyq' } : {}),
    });
    try {
      await save.mutateAsync(body);
      toast.success(question ? 'Question updated' : 'Question created');
      onClose();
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
      title={question ? 'Edit question' : 'New question'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="q-form" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="q-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
        {error && (
          <div className="sm:col-span-3">
            <Alert>{error}</Alert>
          </div>
        )}
        <Field label="Type" error={errors.type}>
          <Select value={type} onChange={(e) => changeType(e.target.value as QuestionType)}>
            <option value="mcq_single">Single correct</option>
            <option value="mcq_multiple">Multiple correct</option>
            <option value="true_false">True / False</option>
          </Select>
        </Field>
        <Field label="Bank" error={errors.bank}>
          <Select value={form.bank} onChange={set('bank')}>
            <option value="">No bank</option>
            {banks.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Difficulty" error={errors.difficulty}>
          <Select value={form.difficulty} onChange={set('difficulty')}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
        </Field>
        <Field label="Question" error={errors.stem} className="sm:col-span-3">
          <Textarea required rows={3} value={form.stem} onChange={set('stem')} />
        </Field>
        <div className="sm:col-span-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Options · mark the correct {type === 'mcq_multiple' ? 'answers' : 'answer'}</span>
            {type !== 'true_false' && options.length < 8 && (
              <Button size="sm" variant="ghost" onClick={() => setOptions((o) => [...o, { key: KEYS[o.length]!, text: '' }])}>
                <Plus className="h-3.5 w-3.5" /> Option
              </Button>
            )}
          </div>
          <div className="space-y-2">
            {options.map((o, i) => (
              <div key={o.key} className="flex items-center gap-2">
                <input
                  type={type === 'mcq_multiple' ? 'checkbox' : 'radio'}
                  name="correct"
                  checked={correct.includes(o.key)}
                  onChange={() => toggleCorrect(o.key)}
                  className="h-4 w-4 text-emerald-600 focus:ring-emerald-500"
                  aria-label={`Option ${o.key} is correct`}
                />
                <span className="w-5 text-sm font-semibold text-slate-500">{o.key}</span>
                <Input required value={o.text} disabled={type === 'true_false'} onChange={(e) => setOptions((opts) => opts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                {type !== 'true_false' && options.length > 2 && (
                  <button type="button" onClick={() => removeOption(i)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove option">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          {(errors.options || errors.correctOptionKeys) && <div className="mt-1 text-xs text-red-600">{errors.options ?? errors.correctOptionKeys}</div>}
        </div>
        <Field label="Explanation" error={errors.explanation} className="sm:col-span-3">
          <Textarea rows={3} value={form.explanation} onChange={set('explanation')} />
        </Field>
        <Field label="Topic" error={errors.topic}>
          <Input value={form.topic} onChange={set('topic')} />
        </Field>
        <Field label="Tags" error={errors.tags} hint="Comma separated" className="sm:col-span-2">
          <Input value={form.tags} onChange={set('tags')} />
        </Field>
        <Field label="Marks" error={errors.marks}>
          <Input type="number" min={0} step="0.25" value={form.marks} onChange={set('marks')} />
        </Field>
        <Field label="Negative marks" error={errors.negativeMarks}>
          <Input type="number" min={0} step="0.25" value={form.negativeMarks} onChange={set('negativeMarks')} />
        </Field>
        <Field label="Status" error={errors.status} hint="Approval requires a reviewer">
          <Select value={form.status} onChange={set('status')}>
            <option value="draft">Draft</option>
            <option value="pending_review">Submit for review</option>
            <option value="approved">Approved</option>
          </Select>
        </Field>
        <Field label="Previous-year exam" error={errors['pyq.examName']} className="sm:col-span-2">
          <Input value={form.pyqExam} onChange={set('pyqExam')} placeholder="e.g. JEE Main" />
        </Field>
        <Field label="Year" error={errors['pyq.year']}>
          <Input type="number" min={1950} max={2100} value={form.pyqYear} onChange={set('pyqYear')} />
        </Field>
      </form>
    </Modal>
  );
}
