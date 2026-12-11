'use client';

import type { QuestionBank } from '@asp/shared';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Can, RequirePermission } from '@/components/guard';
import { QuestionTabs } from '@/components/question-tabs';
import { Alert, Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, Select, Textarea, Toolbar, fmtNum, useConfirm, useToast } from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation, useList, useOptions } from '@/lib/hooks';
import type { ExaminationRow } from '@/lib/types';

export default function BanksPage() {
  return (
    <RequirePermission anyOf={['questions:read']}>
      <Banks />
    </RequirePermission>
  );
}

function Banks() {
  const { can } = useAuth();
  const list = useList<QuestionBank>('banks', '/question-banks');
  const exams = useOptions<ExaminationRow>('examinations', '/examinations', { includeInactive: 'true' });
  const [editing, setEditing] = useState<QuestionBank | 'new' | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const remove = useApiMutation((id: string) => api.delete(`/question-banks/${id}`), ['banks']);

  async function del(b: QuestionBank) {
    if (!(await confirm({ title: `Delete “${b.name}”?`, message: `${b.questionCount} questions are in this bank. Banks with questions may not be deletable until they are moved.`, confirmLabel: 'Delete' }))) return;
    try {
      await remove.mutateAsync(b._id);
      toast.success('Bank deleted');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <>
      <PageHeader
        title="Question bank"
        description="Banks group questions by exam, course or subject."
        actions={
          <Can permission="questions:manage">
            <Button onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" /> New bank
            </Button>
          </Can>
        }
      />
      <QuestionTabs />
      <Card padded={false}>
        <Toolbar>
          <Input className="w-64" placeholder="Search banks" onChange={(e) => list.setFilter('search', e.target.value)} />
          <Select className="w-52" value={String(list.filters.examination ?? '')} onChange={(e) => list.setFilter('examination', e.target.value)}>
            <option value="">All examinations</option>
            {exams.data?.map((x) => (
              <option key={x._id} value={x._id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(b) => b._id}
          columns={[
            {
              key: 'name',
              header: 'Bank',
              cell: (b) => (
                <div>
                  <Link href={`/questions?bank=${b._id}`} className="font-medium text-slate-900 hover:text-brand-700">
                    {b.name}
                  </Link>
                  {b.description && <div className="max-w-md truncate text-xs text-slate-500">{b.description}</div>}
                </div>
              ),
            },
            { key: 'exam', header: 'Examination', cell: (b) => exams.data?.find((x) => x._id === b.examination)?.name ?? '—' },
            { key: 'count', header: 'Questions', cell: (b) => fmtNum(b.questionCount), className: 'text-right' },
            { key: 'vis', header: 'Visibility', cell: (b) => <Badge tone={b.visibility === 'public' ? 'indigo' : 'gray'}>{b.visibility}</Badge> },
            {
              key: 'a',
              header: '',
              className: 'text-right whitespace-nowrap',
              cell: (b) =>
                can('questions:manage') && (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(b)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void del(b)}>
                      Delete
                    </Button>
                  </div>
                ),
            },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {editing && <BankForm bank={editing === 'new' ? null : editing} exams={exams.data ?? []} onClose={() => setEditing(null)} />}
    </>
  );
}

function BankForm({ bank, exams, onClose }: { bank: QuestionBank | null; exams: ExaminationRow[]; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: bank?.name ?? '', description: bank?.description ?? '', examination: bank?.examination ?? '', visibility: bank?.visibility ?? 'organization' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation((body: object) => (bank ? api.patch(`/question-banks/${bank._id}`, body) : api.post('/question-banks', body)), ['banks']);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    try {
      await save.mutateAsync({ ...clean({ name: form.name, description: form.description, visibility: form.visibility }), examination: form.examination || null });
      toast.success('Bank saved');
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
      title={bank ? 'Edit bank' : 'New question bank'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="bank-form" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="bank-form" onSubmit={submit} className="grid gap-4">
        {error && !Object.keys(errors).length && <Alert>{error}</Alert>}
        <Field label="Name" error={errors.name}>
          <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Description" error={errors.description}>
          <Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Examination" error={errors.examination}>
            <Select value={form.examination} onChange={(e) => setForm({ ...form, examination: e.target.value })}>
              <option value="">None</option>
              {exams.map((x) => (
                <option key={x._id} value={x._id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Visibility" error={errors.visibility}>
            <Select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value as QuestionBank['visibility'] })}>
              <option value="private">Private (me)</option>
              <option value="organization">Organization</option>
              <option value="public">Public</option>
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
