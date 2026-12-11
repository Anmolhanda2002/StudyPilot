'use client';

import type { StudyDocument } from '@asp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Search, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { DocStatus, isProcessing } from '@/components/doc-status';
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, Input, Modal, PageHeader, Pagination, Select, Skeleton, Tabs } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api } from '@/lib/api';
import { formatBytes, timeAgo } from '@/lib/format';
import type { RetrievedChunk } from '@/lib/types';
import { useFormError } from '@/lib/use-form-error';

const ACCEPT = '.pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg';

export default function DocumentsPage() {
  const [scope, setScope] = useState<'all' | 'mine' | 'shared'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const q = useQuery({
    queryKey: ['documents', { scope, search, page }],
    queryFn: () => api.list<StudyDocument>('/documents', { scope, search, page, limit: 15 }),
    placeholderData: keepPreviousData,
    // Poll while anything is still being processed.
    refetchInterval: (query) => (query.state.data?.items.some((d) => isProcessing(d.status)) ? 3000 : false),
  });

  return (
    <div>
      <PageHeader
        title="Documents"
        description="Upload notes, books and papers. They become searchable and power your AI tutor, quizzes and flashcards."
        actions={
          <>
            <Button variant="secondary" onClick={() => setSearchOpen(true)}>
              <Search className="size-4" /> Semantic search
            </Button>
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="size-4" /> Upload
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={scope}
          onChange={(v) => {
            setScope(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: 'All' },
            { value: 'mine', label: 'Mine' },
            { value: 'shared', label: 'Shared with me' },
          ]}
        />
        <Input placeholder="Filter by title…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="sm:w-64" aria-label="Filter documents" />
      </div>
      <ErrorAlert error={q.error} onRetry={() => q.refetch()} className="mb-4" />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.data && q.data.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-8" />}
          title="No documents yet"
          description="Upload a PDF, Word file, text file or image to get started."
          action={<Button onClick={() => setUploadOpen(true)}>Upload a document</Button>}
        />
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {q.data?.items.map((d) => (
              <li key={d._id}>
                <Link href={`/documents/${d._id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50">
                  <FileText className="size-5 shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{d.title}</p>
                    <p className="text-xs text-slate-500">
                      {formatBytes(d.sizeBytes)}
                      {d.pageCount ? ` · ${d.pageCount} pages` : ''} · {timeAgo(d.createdAt)}
                    </p>
                  </div>
                  {d.visibility !== 'private' && <Badge tone="blue">{d.visibility}</Badge>}
                  <DocStatus status={d.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {q.data && <Pagination page={page} totalPages={q.data.pagination.totalPages} onChange={setPage} />}
      <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} />
      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}

function UploadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState('private');
  const form = useFormError();

  const upload = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('file', file!);
      if (title.trim()) fd.append('title', title.trim());
      fd.append('visibility', visibility);
      return api.post<StudyDocument>('/documents', fd);
    },
    onSuccess: () => {
      toast('Uploaded. Processing has started.');
      qc.invalidateQueries({ queryKey: ['documents'] });
      setFile(null);
      setTitle('');
      onClose();
    },
    onError: form.setError,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    form.clear();
    if (file) upload.mutate();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Upload a document"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="upload-form" loading={upload.isPending} disabled={!file}>
            Upload
          </Button>
        </>
      }
    >
      <form id="upload-form" onSubmit={submit} className="space-y-4">
        <ErrorAlert error={form.banner(['title', 'visibility'])} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f) setFile(f);
          }}
          className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 px-4 py-8 text-center hover:border-indigo-400 hover:bg-indigo-50/40"
        >
          <Upload className="mb-2 size-6 text-slate-400" />
          {file ? (
            <span className="text-sm font-medium text-slate-900">
              {file.name} <span className="text-slate-500">({formatBytes(file.size)})</span>
            </span>
          ) : (
            <>
              <span className="text-sm font-medium text-slate-900">Click to choose or drop a file</span>
              <span className="mt-1 text-xs text-slate-500">PDF, DOCX, TXT, MD, CSV, PNG or JPG</span>
            </>
          )}
        </button>
        <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <Field label="Title (optional)" htmlFor="doc-title" error={form.field('title')}>
          <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Defaults to the file name" />
        </Field>
        <Field label="Visibility" htmlFor="doc-vis" error={form.field('visibility')}>
          <Select id="doc-vis" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="private">Private (only me)</option>
            <option value="organization">My organization</option>
          </Select>
        </Field>
      </form>
    </Modal>
  );
}

function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const search = useMutation({ mutationFn: (q: string) => api.post<RetrievedChunk[]>('/documents/search', { query: q, limit: 10 }) });
  return (
    <Modal open={open} onClose={onClose} title="Search your documents" wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim().length >= 2) search.mutate(query.trim());
        }}
        className="flex gap-2"
      >
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ask about a concept, e.g. “photosynthesis light reactions”" autoFocus aria-label="Search query" />
        <Button type="submit" loading={search.isPending}>
          Search
        </Button>
      </form>
      <div className="mt-4 space-y-3">
        <ErrorAlert error={search.error} />
        {search.data && search.data.length === 0 && <p className="text-sm text-slate-500">No relevant passages found.</p>}
        {search.data?.map((h) => (
          <Link key={h.chunkId} href={`/documents/${h.documentId}`} onClick={onClose} className="block rounded-lg border border-slate-200 p-3 hover:border-indigo-300">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="truncate font-medium text-slate-800">
                {h.documentTitle}
                {h.page ? ` · p. ${h.page}` : ''}
              </span>
              <span>{Math.round(h.score * 100)}% match</span>
            </div>
            <p className="line-clamp-4 text-sm text-slate-700">{h.text}</p>
          </Link>
        ))}
      </div>
    </Modal>
  );
}
