'use client';

import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { CatalogTabs } from '@/components/catalog-tabs';
import { Can, RequirePermission } from '@/components/guard';
import { Alert, Badge, Button, Card, Checkbox, DataTable, Field, Input, Modal, PageHeader, Pagination, Select, Textarea, Toolbar, useConfirm, useToast } from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation, useList, useOptions } from '@/lib/hooks';
import type { CategoryRow, ExaminationRow } from '@/lib/types';

export default function ExaminationsPage() {
  return (
    <RequirePermission anyOf={['catalog:read']}>
      <Examinations />
    </RequirePermission>
  );
}

const catName = (e: ExaminationRow, cats: CategoryRow[] | undefined) =>
  typeof e.category === 'object' ? e.category.name : (cats?.find((c) => c._id === e.category)?.name ?? '—');

function Examinations() {
  const { can } = useAuth();
  const cats = useOptions<CategoryRow>('categories', '/exam-categories', { includeInactive: 'true' });
  const list = useList<ExaminationRow>('examinations', '/examinations', { includeInactive: 'true' });
  const [editing, setEditing] = useState<ExaminationRow | 'new' | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const remove = useApiMutation((id: string) => api.delete(`/examinations/${id}`), ['examinations']);

  async function del(x: ExaminationRow) {
    if (!(await confirm({ title: `Delete ${x.name}?`, message: 'Courses and questions linked to this examination keep working but lose the link.', confirmLabel: 'Delete' }))) return;
    try {
      await remove.mutateAsync(x._id);
      toast.success('Examination deleted');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <>
      <PageHeader
        title="Exam catalog"
        description="Competitive and board examinations students prepare for."
        actions={
          <Can permission="catalog:manage">
            <Button onClick={() => setEditing('new')} disabled={!cats.data?.length}>
              <Plus className="h-4 w-4" /> New examination
            </Button>
          </Can>
        }
      />
      <CatalogTabs />
      <Card padded={false}>
        <Toolbar>
          <Input className="w-64" placeholder="Search examinations" onChange={(e) => list.setFilter('search', e.target.value)} />
          <Select className="w-52" value={String(list.filters.category ?? '')} onChange={(e) => list.setFilter('category', e.target.value)}>
            <option value="">All categories</option>
            {cats.data?.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(x) => x._id}
          columns={[
            {
              key: 'name',
              header: 'Examination',
              cell: (x) => (
                <div>
                  <div className="font-medium text-slate-900">
                    {x.name} {x.shortName && <span className="text-slate-400">({x.shortName})</span>}
                  </div>
                  {x.conductingBody && <div className="text-xs text-slate-500">{x.conductingBody}</div>}
                </div>
              ),
            },
            { key: 'cat', header: 'Category', cell: (x) => catName(x, cats.data) },
            {
              key: 'pattern',
              header: 'Pattern',
              cell: (x) =>
                x.pattern?.durationMinutes ? (
                  <span className="text-xs text-slate-600">
                    {x.pattern.totalQuestions ?? '?'} Qs · {x.pattern.totalMarks ?? '?'} marks · {x.pattern.durationMinutes} min
                  </span>
                ) : (
                  '—'
                ),
            },
            { key: 'active', header: 'Status', cell: (x) => (x.isActive ? <Badge tone="green">active</Badge> : <Badge>hidden</Badge>) },
            {
              key: 'a',
              header: '',
              className: 'text-right whitespace-nowrap',
              cell: (x) =>
                can('catalog:manage') && (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(x)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void del(x)}>
                      Delete
                    </Button>
                  </div>
                ),
            },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {editing && <ExamForm exam={editing === 'new' ? null : editing} cats={cats.data ?? []} onClose={() => setEditing(null)} />}
    </>
  );
}

function ExamForm({ exam, cats, onClose }: { exam: ExaminationRow | null; cats: CategoryRow[]; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    category: exam ? (typeof exam.category === 'object' ? exam.category._id : exam.category) : (cats[0]?._id ?? ''),
    name: exam?.name ?? '',
    shortName: exam?.shortName ?? '',
    conductingBody: exam?.conductingBody ?? '',
    officialUrl: exam?.officialUrl ?? '',
    description: exam?.description ?? '',
    durationMinutes: String(exam?.pattern?.durationMinutes ?? ''),
    totalMarks: String(exam?.pattern?.totalMarks ?? ''),
    totalQuestions: String(exam?.pattern?.totalQuestions ?? ''),
    negativeMarking: String(exam?.pattern?.negativeMarking ?? ''),
    isActive: exam?.isActive ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation((body: object) => (exam ? api.patch(`/examinations/${exam._id}`, body) : api.post('/examinations', body)), ['examinations']);
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    const pattern = clean({ durationMinutes: num(form.durationMinutes), totalMarks: num(form.totalMarks), totalQuestions: num(form.totalQuestions), negativeMarking: num(form.negativeMarking) });
    try {
      await save.mutateAsync(
        clean({
          category: form.category,
          name: form.name,
          shortName: form.shortName,
          conductingBody: form.conductingBody,
          officialUrl: form.officialUrl,
          description: form.description,
          isActive: form.isActive,
          pattern: Object.keys(pattern).length ? pattern : undefined,
        }),
      );
      toast.success('Examination saved');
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
      title={exam ? 'Edit examination' : 'New examination'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="exam-form" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="exam-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {error && !Object.keys(errors).length && (
          <div className="sm:col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
        <Field label="Category" error={errors.category}>
          <Select value={form.category} onChange={set('category')}>
            {cats.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Name" error={errors.name}>
          <Input required value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Short name" error={errors.shortName}>
          <Input value={form.shortName} onChange={set('shortName')} placeholder="e.g. JEE" />
        </Field>
        <Field label="Conducting body" error={errors.conductingBody}>
          <Input value={form.conductingBody} onChange={set('conductingBody')} />
        </Field>
        <Field label="Official website" error={errors.officialUrl} className="sm:col-span-2">
          <Input type="url" value={form.officialUrl} onChange={set('officialUrl')} placeholder="https://" />
        </Field>
        <Field label="Description" error={errors.description} className="sm:col-span-2">
          <Textarea rows={3} value={form.description} onChange={set('description')} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
          <Field label="Duration (min)" error={errors['pattern.durationMinutes']}>
            <Input type="number" min={1} value={form.durationMinutes} onChange={set('durationMinutes')} />
          </Field>
          <Field label="Total marks" error={errors['pattern.totalMarks']}>
            <Input type="number" min={0} value={form.totalMarks} onChange={set('totalMarks')} />
          </Field>
          <Field label="Questions" error={errors['pattern.totalQuestions']}>
            <Input type="number" min={0} value={form.totalQuestions} onChange={set('totalQuestions')} />
          </Field>
          <Field label="Negative marks" error={errors['pattern.negativeMarking']}>
            <Input type="number" min={0} step="0.25" value={form.negativeMarking} onChange={set('negativeMarking')} />
          </Field>
        </div>
        <Checkbox label="Visible to students" checked={form.isActive} onChange={(v) => setForm((f) => ({ ...f, isActive: v }))} />
      </form>
    </Modal>
  );
}
