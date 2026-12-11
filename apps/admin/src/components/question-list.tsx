'use client';

import type { Question, QuestionBank } from '@asp/shared';
import clsx from 'clsx';
import { Check, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { QuestionForm } from '@/components/question-form';
import { QuestionTabs } from '@/components/question-tabs';
import { Badge, Button, Card, DataTable, Input, Modal, PageHeader, Pagination, Select, StatusBadge, Textarea, Toolbar, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation, useDebounced, useList, useOptions } from '@/lib/hooks';

const typeLabel = { mcq_single: 'Single', mcq_multiple: 'Multiple', true_false: 'True/False' } as const;
const diffTone = { easy: 'green', medium: 'amber', hard: 'red' } as const;

export function QuestionPreview({ q }: { q: Question }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="whitespace-pre-wrap font-medium text-slate-900">{q.stem}</p>
      <ul className="space-y-1">
        {q.options.map((o) => (
          <li
            key={o.key}
            className={clsx('flex gap-2 rounded-md border px-2 py-1', q.correctOptionKeys.includes(o.key) ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200')}
          >
            <span className="font-semibold">{o.key}.</span> {o.text}
          </li>
        ))}
      </ul>
      {q.explanation && (
        <div className="rounded-md bg-slate-50 p-2 text-slate-600">
          <span className="font-medium text-slate-700">Explanation: </span>
          {q.explanation}
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        <Badge>{typeLabel[q.type]}</Badge>
        <Badge tone={diffTone[q.difficulty]}>{q.difficulty}</Badge>
        <Badge>source: {q.source}</Badge>
        {q.topic && <Badge tone="blue">{q.topic}</Badge>}
        {q.pyq?.year && (
          <Badge tone="indigo">
            PYQ {q.pyq.examName} {q.pyq.year}
          </Badge>
        )}
        {q.tags.map((t) => (
          <Badge key={t}>#{t}</Badge>
        ))}
      </div>
    </div>
  );
}

export function QuestionList({ mode }: { mode: 'all' | 'review' }) {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const list = useList<Question>('questions', '/questions', mode === 'review' ? { status: 'pending_review' } : {});
  const { setFilter } = list;
  useEffect(() => setFilter('search', debounced), [debounced, setFilter]);
  useEffect(() => {
    // Deep link from the banks page: /questions?bank=<id>
    const bank = new URLSearchParams(window.location.search).get('bank');
    if (bank) setFilter('bank', bank);
  }, [setFilter]);
  const banks = useOptions<QuestionBank>('banks', '/question-banks');
  const [editing, setEditing] = useState<Question | 'new' | null>(null);
  const [preview, setPreview] = useState<Question | null>(null);
  const [rejecting, setRejecting] = useState<Question | null>(null);
  const [notes, setNotes] = useState('');
  const confirm = useConfirm();
  const toast = useToast();
  const remove = useApiMutation((id: string) => api.delete(`/questions/${id}`), ['questions', 'banks']);
  const review = useApiMutation(({ id, decision, notes }: { id: string; decision: 'approved' | 'rejected'; notes?: string }) => api.post(`/questions/${id}/review`, { decision, ...(notes ? { notes } : {}) }), ['questions']);

  async function decide(q: Question, decision: 'approved' | 'rejected', n?: string) {
    try {
      await review.mutateAsync({ id: q._id, decision, ...(n ? { notes: n } : {}) });
      toast.success(decision === 'approved' ? 'Question approved' : 'Question rejected');
      setPreview(null);
      setRejecting(null);
      setNotes('');
    } catch (e) {
      toast.error(e);
    }
  }

  async function del(q: Question) {
    if (!(await confirm({ title: 'Delete question?', message: 'Mock exams that already use it keep their copy of the results.', confirmLabel: 'Delete' }))) return;
    try {
      await remove.mutateAsync(q._id);
      toast.success('Question deleted');
    } catch (e) {
      toast.error(e);
    }
  }

  const bankName = (id: string | null) => (id ? (banks.data?.find((b) => b._id === id)?.name ?? '—') : '—');

  return (
    <>
      <PageHeader
        title="Question bank"
        description={mode === 'review' ? 'Questions waiting for approval. Only approved questions appear in mock exams and practice.' : 'All questions in your organization.'}
        actions={
          can('questions:manage') && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" /> New question
            </Button>
          )
        }
      />
      <QuestionTabs />
      <Card padded={false}>
        <Toolbar>
          <Input className="w-64" placeholder="Search question text" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select className="w-44" value={String(list.filters.bank ?? '')} onChange={(e) => list.setFilter('bank', e.target.value)}>
            <option value="">All banks</option>
            {banks.data?.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name}
              </option>
            ))}
          </Select>
          {mode === 'all' && (
            <Select className="w-40" value={String(list.filters.status ?? '')} onChange={(e) => list.setFilter('status', e.target.value)}>
              <option value="">Any status</option>
              <option value="draft">Draft</option>
              <option value="pending_review">Pending review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="archived">Archived</option>
            </Select>
          )}
          <Select className="w-32" value={String(list.filters.difficulty ?? '')} onChange={(e) => list.setFilter('difficulty', e.target.value)}>
            <option value="">Difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </Select>
          <Select className="w-36" value={String(list.filters.type ?? '')} onChange={(e) => list.setFilter('type', e.target.value)}>
            <option value="">Any type</option>
            <option value="mcq_single">Single correct</option>
            <option value="mcq_multiple">Multiple correct</option>
            <option value="true_false">True/False</option>
          </Select>
          <Select className="w-32" value={String(list.filters.source ?? '')} onChange={(e) => list.setFilter('source', e.target.value)}>
            <option value="">Any source</option>
            <option value="manual">Manual</option>
            <option value="ai">AI</option>
            <option value="pyq">PYQ</option>
            <option value="import">Import</option>
          </Select>
          <Input className="w-36" placeholder="Topic" onChange={(e) => list.setFilter('topic', e.target.value)} />
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(q) => q._id}
          onRowClick={setPreview}
          empty={<div className="py-10 text-center text-sm text-slate-500">{mode === 'review' ? 'The review queue is empty. 🎉' : 'No questions match these filters.'}</div>}
          columns={[
            { key: 'stem', header: 'Question', cell: (q) => <div className="max-w-xl truncate font-medium text-slate-800">{q.stem}</div> },
            { key: 'type', header: 'Type', cell: (q) => typeLabel[q.type] },
            { key: 'diff', header: 'Difficulty', cell: (q) => <Badge tone={diffTone[q.difficulty]}>{q.difficulty}</Badge> },
            { key: 'topic', header: 'Topic', cell: (q) => q.topic ?? '—' },
            { key: 'bank', header: 'Bank', cell: (q) => bankName(q.bank) },
            { key: 'src', header: 'Source', cell: (q) => q.source },
            { key: 'status', header: 'Status', cell: (q) => <StatusBadge status={q.status} /> },
            {
              key: 'a',
              header: '',
              className: 'text-right whitespace-nowrap',
              cell: (q) => (
                <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                  {can('questions:review') && q.status === 'pending_review' && (
                    <>
                      <Button size="sm" variant="ghost" className="text-emerald-700" onClick={() => void decide(q, 'approved')}>
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setRejecting(q)}>
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                  {can('questions:manage') && mode === 'all' && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(q)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void del(q)}>
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {editing && <QuestionForm question={editing === 'new' ? null : editing} banks={banks.data ?? []} {...(list.filters.bank ? { defaultBank: String(list.filters.bank) } : {})} onClose={() => setEditing(null)} />}
      {preview && (
        <Modal
          open
          onClose={() => setPreview(null)}
          title="Question"
          footer={
            <>
              {can('questions:manage') && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setEditing(preview);
                    setPreview(null);
                  }}
                >
                  Edit
                </Button>
              )}
              {can('questions:review') && preview.status === 'pending_review' && (
                <>
                  <Button variant="danger" onClick={() => setRejecting(preview)}>
                    Reject
                  </Button>
                  <Button loading={review.isPending} onClick={() => void decide(preview, 'approved')}>
                    Approve
                  </Button>
                </>
              )}
            </>
          }
        >
          <QuestionPreview q={preview} />
        </Modal>
      )}
      {rejecting && (
        <Modal
          open
          size="sm"
          onClose={() => setRejecting(null)}
          title="Reject question"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRejecting(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={review.isPending} onClick={() => void decide(rejecting, 'rejected', notes.trim())}>
                Reject
              </Button>
            </>
          }
        >
          <p className="mb-2 line-clamp-3 text-sm text-slate-600">{rejecting.stem}</p>
          <Textarea rows={3} placeholder="Reason (shown to the author)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Modal>
      )}
    </>
  );
}
