'use client';

import type { StudyDocument } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Layers, ListChecks, MessageSquareText, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { DocStatus, isProcessing } from '@/components/doc-status';
import { DownloadButton } from '@/components/download-button';
import { Markdown } from '@/components/markdown';
import { Button, Card, CardHeader, ErrorAlert, LinkButton, Loading, Modal, Pagination, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatBytes, formatDateTime } from '@/lib/format';
import type { DocumentChunk } from '@/lib/types';

export default function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [chunkPage, setChunkPage] = useState(1);
  const [language, setLanguage] = useState('en');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const doc = useQuery({
    queryKey: ['document', id],
    queryFn: () => api.get<StudyDocument>(`/documents/${id}`),
    refetchInterval: (q) => (q.state.data && isProcessing(q.state.data.status) ? 3000 : false),
  });
  const ready = doc.data?.status === 'completed';
  const chunks = useQuery({
    queryKey: ['document', id, 'chunks', chunkPage],
    queryFn: () => api.list<DocumentChunk>(`/documents/${id}/chunks`, { page: chunkPage, limit: 10 }),
    enabled: ready,
  });

  const summary = useMutation({
    mutationFn: (regenerate: boolean) => api.post<{ summary: string; cached: boolean }>(`/documents/${id}/summary`, { language, regenerate }),
    onSuccess: (data) => qc.setQueryData<StudyDocument>(['document', id], (d) => (d ? { ...d, aiSummary: data.summary } : d)),
  });
  const reprocess = useMutation({
    mutationFn: () => api.post(`/documents/${id}/reprocess`),
    onSuccess: () => {
      toast('Reprocessing started');
      qc.invalidateQueries({ queryKey: ['document', id] });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/documents/${id}`),
    onSuccess: () => {
      toast('Document deleted');
      qc.invalidateQueries({ queryKey: ['documents'] });
      router.replace('/documents');
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  if (doc.isPending) return <Loading />;
  if (doc.isError) return <ErrorAlert error={doc.error} onRetry={() => doc.refetch()} />;
  const d = doc.data;

  return (
    <div className="space-y-6">
      <Link href="/documents" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Documents
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold text-slate-900">{d.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <DocStatus status={d.status} />
            <span>{d.originalName}</span>·<span>{formatBytes(d.sizeBytes)}</span>
            {d.pageCount ? <>· <span>{d.pageCount} pages</span></> : null}
            {d.ocrApplied && <>· <span>OCR</span></>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <DownloadButton documentId={d._id} fileName={d.originalName} className="" />
          <Button variant="secondary" size="sm" onClick={() => reprocess.mutate()} loading={reprocess.isPending} disabled={isProcessing(d.status)}>
            <RefreshCw className="size-4" /> Reprocess
          </Button>
          <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="size-4" /> Delete
          </Button>
        </div>
      </div>

      {d.status === 'failed' && (
        <ErrorAlert error={new Error(d.processing.error ?? 'Processing failed. Try reprocessing, or upload a clearer copy.')} />
      )}
      {isProcessing(d.status) && (
        <Card className="p-5 text-sm text-slate-600">We’re extracting and indexing this document. This page updates automatically.</Card>
      )}

      {ready && (
        <div className="grid gap-3 sm:grid-cols-3">
          <LinkButton href={`/tutor?document=${d._id}`} variant="secondary">
            <MessageSquareText className="size-4" /> Ask the tutor
          </LinkButton>
          <LinkButton href={`/quizzes/new?document=${d._id}`} variant="secondary">
            <ListChecks className="size-4" /> Generate a quiz
          </LinkButton>
          <LinkButton href={`/flashcards?generateFrom=${d._id}`} variant="secondary">
            <Layers className="size-4" /> Make flashcards
          </LinkButton>
        </div>
      )}

      {ready && (
        <Card>
          <CardHeader
            title="AI summary"
            action={
              <div className="flex items-center gap-2">
                <Select value={language} onChange={(e) => setLanguage(e.target.value)} className="w-28 py-1 text-xs" aria-label="Summary language">
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="pa">Punjabi</option>
                </Select>
                <Button size="sm" onClick={() => summary.mutate(!!d.aiSummary)} loading={summary.isPending}>
                  <Sparkles className="size-4" /> {d.aiSummary ? 'Regenerate' : 'Summarise'}
                </Button>
              </div>
            }
          />
          <div className="p-5">
            <ErrorAlert error={summary.error} className="mb-3" />
            {d.aiSummary ? <Markdown>{d.aiSummary}</Markdown> : <p className="text-sm text-slate-500">Generate a structured summary with key concepts and likely exam questions.</p>}
          </div>
        </Card>
      )}

      {ready && (
        <Card>
          <CardHeader title="Extracted sections" subtitle={`${d.chunkCount} chunks indexed · processed ${formatDateTime(d.processing.completedAt)}`} />
          <div className="divide-y divide-slate-100">
            <ErrorAlert error={chunks.error} className="m-4" />
            {chunks.data?.items.map((c) => (
              <div key={c._id} className="px-5 py-3">
                <div className="mb-1 flex gap-2 text-xs text-slate-500">
                  <span>#{c.chunkIndex + 1}</span>
                  {c.pageStart && <span>Page {c.pageStart}{c.pageEnd && c.pageEnd !== c.pageStart ? `–${c.pageEnd}` : ''}</span>}
                  {c.heading && <span className="font-medium text-slate-700">{c.heading}</span>}
                </div>
                <p className="text-sm text-slate-700">{c.preview}…</p>
              </div>
            ))}
          </div>
          {chunks.data && (
            <div className="px-5 pb-4">
              <Pagination page={chunkPage} totalPages={chunks.data.pagination.totalPages} onChange={setChunkPage} />
            </div>
          )}
        </Card>
      )}

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete document?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">This removes the file and its search index. Tutor answers that cited it will keep their text. This cannot be undone.</p>
      </Modal>
    </div>
  );
}
