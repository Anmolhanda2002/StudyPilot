'use client';

import type { ChatMessage, Citation, Conversation, StudyDocument } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { FileText, MessageSquarePlus, RotateCcw, Send, Settings2, Square, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Markdown } from './markdown';
import { useToast } from './toast';
import { Badge, Button, EmptyState, ErrorAlert, Field, Input, Loading, Modal, Select, Spinner } from './ui';
import { api, errorMessage } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { ConversationDetail, CourseListItem } from '@/lib/types';
import { useFormError } from '@/lib/use-form-error';

interface Pending {
  question: string;
  answer: string;
  citations: Citation[];
  replacing?: string;
}

export function TutorWorkspace({ conversationId, initialDocument }: { conversationId?: string; initialDocument?: string }) {
  const router = useRouter();
  const [newOpen, setNewOpen] = useState(!conversationId && !!initialDocument);
  const list = useQuery({ queryKey: ['conversations'], queryFn: () => api.list<Conversation>('/tutor/conversations', { limit: 50 }) });

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100vh-4rem)] sm:-mx-6 lg:-mx-8">
      <aside className={clsx('w-full shrink-0 flex-col border-r border-slate-200 bg-white md:flex md:w-72', conversationId ? 'hidden' : 'flex')}>
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h1 className="font-semibold text-slate-900">AI Tutor</h1>
          <Button size="sm" onClick={() => setNewOpen(true)}>
            <MessageSquarePlus className="size-4" /> New
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {list.isPending && <Loading />}
          <ErrorAlert error={list.error} className="m-2" />
          {list.data?.items.length === 0 && <p className="p-4 text-sm text-slate-500">No conversations yet. Start one to ask questions about your syllabus or documents.</p>}
          {list.data?.items.map((c) => (
            <Link
              key={c._id}
              href={`/tutor/${c._id}`}
              className={clsx('block rounded-lg px-3 py-2', c._id === conversationId ? 'bg-indigo-50' : 'hover:bg-slate-50')}
            >
              <p className={clsx('truncate text-sm font-medium', c._id === conversationId ? 'text-indigo-700' : 'text-slate-800')}>{c.title}</p>
              <p className="text-xs text-slate-500">
                {c.mode === 'documents' ? `${c.documents.length} document${c.documents.length === 1 ? '' : 's'}` : c.mode === 'course' ? 'Course' : 'General'} ·{' '}
                {timeAgo(c.lastMessageAt ?? c.createdAt)}
              </p>
            </Link>
          ))}
        </div>
      </aside>
      <section className={clsx('min-w-0 flex-1 flex-col bg-slate-50', conversationId ? 'flex' : 'hidden md:flex')}>
        {conversationId ? (
          <Chat key={conversationId} id={conversationId} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6">
            <EmptyState
              title="Ask anything"
              description="Get step-by-step explanations grounded in your documents, with page citations. Answers in English, Hindi or Punjabi."
              action={<Button onClick={() => setNewOpen(true)}>Start a conversation</Button>}
            />
          </div>
        )}
      </section>
      <NewConversationModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        initialDocument={initialDocument}
        onCreated={(id) => {
          setNewOpen(false);
          router.push(`/tutor/${id}`);
        }}
      />
    </div>
  );
}

function Chat({ id }: { id: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [streamError, setStreamError] = useState<unknown>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const q = useQuery({ queryKey: ['conversation', id], queryFn: () => api.get<ConversationDetail>(`/tutor/conversations/${id}`, { limit: 100 }) });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [q.data?.messages.length, pending?.answer]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const feedback = useMutation({
    mutationFn: ({ messageId, value }: { messageId: string; value: 'up' | 'down' | null }) => api.post(`/tutor/messages/${messageId}/feedback`, { feedback: value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['conversation', id] }),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/tutor/conversations/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      router.replace('/tutor');
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  async function run(path: string, body: unknown, p: Pending) {
    setPending(p);
    setStreamError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await api.stream<{ citations: Citation[] }>(path, body, {
        signal: controller.signal,
        onMeta: (m) => setPending((cur) => (cur ? { ...cur, citations: m.citations ?? [] } : cur)),
        onDelta: (t) => setPending((cur) => (cur ? { ...cur, answer: cur.answer + t } : cur)),
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') setStreamError(err);
    } finally {
      abortRef.current = null;
      await qc.invalidateQueries({ queryKey: ['conversation', id] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
      setPending(null);
    }
  }

  function send(e?: FormEvent) {
    e?.preventDefault();
    const content = input.trim();
    if (!content || pending) return;
    setInput('');
    void run(`/tutor/conversations/${id}/messages`, { content, stream: true }, { question: content, answer: '', citations: [] });
  }

  function regenerate(messageId: string) {
    if (pending) return;
    void run(`/tutor/messages/${messageId}/regenerate`, { stream: true }, { question: '', answer: '', citations: [], replacing: messageId });
  }

  if (q.isPending) return <Loading />;
  if (q.isError) return <div className="p-6"><ErrorAlert error={q.error} onRetry={() => q.refetch()} /></div>;
  const { conversation, messages } = q.data;
  const shown = pending?.replacing ? messages.filter((m) => m._id !== pending.replacing) : messages;
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const docs = (conversation.documents as unknown[]).filter((d): d is { _id: string; title: string } => typeof d === 'object' && d !== null);

  return (
    <>
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <Link href="/tutor" className="text-sm text-slate-500 md:hidden">
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold text-slate-900">{conversation.title}</h2>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <Badge>{conversation.language.toUpperCase()}</Badge>
            {conversation.explanationStyle !== 'default' && <Badge>{conversation.explanationStyle.replace('_', ' ')}</Badge>}
            {docs.map((d) => (
              <Badge key={d._id} tone="blue">
                <FileText className="size-3" /> {d.title}
              </Badge>
            ))}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)} aria-label="Conversation settings">
          <Settings2 className="size-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => confirm('Delete this conversation?') && remove.mutate()} aria-label="Delete conversation">
          <Trash2 className="size-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {shown.length === 0 && !pending && (
            <p className="text-center text-sm text-slate-500">Ask your first question{docs.length ? ' about the selected documents' : ''}.</p>
          )}
          {shown.map((m) => (
            <MessageBubble
              key={m._id}
              m={m}
              canRegenerate={m._id === lastAssistant?._id && !pending}
              onRegenerate={() => regenerate(m._id)}
              onFeedback={(value) => feedback.mutate({ messageId: m._id, value: m.feedback === value ? null : value })}
            />
          ))}
          {pending && (
            <>
              {pending.question && <UserBubble text={pending.question} />}
              <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white p-4 shadow-sm">
                {pending.answer ? <Markdown>{pending.answer}</Markdown> : <span className="flex items-center gap-2 text-sm text-slate-500"><Spinner className="size-4" /> Thinking…</span>}
                {pending.citations.length > 0 && <Citations citations={pending.citations} />}
              </div>
            </>
          )}
          <ErrorAlert error={streamError} />
          <div ref={bottomRef} />
        </div>
      </div>

      <form onSubmit={send} className="border-t border-slate-200 bg-white p-4">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={Math.min(6, Math.max(1, input.split('\n').length))}
            maxLength={8000}
            placeholder="Ask a question… (Shift+Enter for a new line)"
            className="block w-full resize-none rounded-xl border-0 px-4 py-3 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-indigo-600"
            aria-label="Message"
          />
          {pending ? (
            <Button variant="secondary" onClick={() => abortRef.current?.abort()} aria-label="Stop">
              <Square className="size-4" />
            </Button>
          ) : (
            <Button type="submit" disabled={!input.trim()} aria-label="Send">
              <Send className="size-4" />
            </Button>
          )}
        </div>
      </form>
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} conversation={conversation} />
    </>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-3 text-sm text-white">{text}</div>
    </div>
  );
}

function MessageBubble({ m, canRegenerate, onRegenerate, onFeedback }: { m: ChatMessage; canRegenerate: boolean; onRegenerate: () => void; onFeedback: (v: 'up' | 'down') => void }) {
  if (m.role === 'user') return <UserBubble text={m.content} />;
  return (
    <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white p-4 shadow-sm">
      <Markdown>{m.content}</Markdown>
      {m.groundingStatus === 'not_found' && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">This answer isn’t backed by your documents; double-check it against your study material.</p>
      )}
      {m.citations.length > 0 && <Citations citations={m.citations} />}
      <div className="mt-3 flex items-center gap-1 text-slate-400">
        <button onClick={() => onFeedback('up')} aria-label="Helpful" aria-pressed={m.feedback === 'up'} className={clsx('rounded p-1 hover:bg-slate-100', m.feedback === 'up' && 'text-emerald-600')}>
          <ThumbsUp className="size-4" />
        </button>
        <button onClick={() => onFeedback('down')} aria-label="Not helpful" aria-pressed={m.feedback === 'down'} className={clsx('rounded p-1 hover:bg-slate-100', m.feedback === 'down' && 'text-red-600')}>
          <ThumbsDown className="size-4" />
        </button>
        {canRegenerate && (
          <button onClick={onRegenerate} className="ml-1 inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs hover:bg-slate-100 hover:text-slate-700">
            <RotateCcw className="size-3.5" /> Regenerate
          </button>
        )}
      </div>
    </div>
  );
}

function Citations({ citations }: { citations: Citation[] }) {
  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Sources</p>
      <ol className="space-y-1">
        {citations.map((c, i) => (
          <li key={`${c.chunkId}-${i}`} className="text-xs">
            <Link href={`/documents/${c.document}`} className="text-indigo-600 hover:underline" title={c.excerpt}>
              [{i + 1}] {c.documentTitle ?? 'Document'}
              {c.page ? `, p. ${c.page}` : ''}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

function DocumentPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const docs = useQuery({ queryKey: ['documents', 'ready-options'], queryFn: () => api.list<StudyDocument>('/documents', { status: 'completed', limit: 100 }) });
  if (docs.isPending) return <Spinner />;
  if (!docs.data?.items.length) return <p className="text-sm text-slate-500">No processed documents yet. <Link href="/documents" className="text-indigo-600 underline">Upload one</Link>.</p>;
  return (
    <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
      {docs.data.items.map((d) => (
        <label key={d._id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
          <input
            type="checkbox"
            checked={value.includes(d._id)}
            onChange={(e) => onChange(e.target.checked ? [...value, d._id] : value.filter((x) => x !== d._id))}
            className="rounded border-slate-300 text-indigo-600"
          />
          <span className="truncate">{d.title}</span>
        </label>
      ))}
    </div>
  );
}

function NewConversationModal({ open, onClose, onCreated, initialDocument }: { open: boolean; onClose: () => void; onCreated: (id: string) => void; initialDocument?: string }) {
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'general' | 'documents' | 'course'>(initialDocument ? 'documents' : 'general');
  const [documents, setDocuments] = useState<string[]>(initialDocument ? [initialDocument] : []);
  const [course, setCourse] = useState('');
  const [language, setLanguage] = useState('en');
  const [explanationStyle, setStyle] = useState('default');
  const form = useFormError();
  const courses = useQuery({ queryKey: ['courses', 'options'], queryFn: () => api.list<CourseListItem>('/courses', { limit: 100 }), enabled: open && mode === 'course' });

  const create = useMutation({
    mutationFn: () =>
      api.post<Conversation>('/tutor/conversations', {
        ...(title.trim() ? { title: title.trim() } : {}),
        mode,
        ...(mode === 'documents' ? { documents } : {}),
        ...(mode === 'course' && course ? { course } : {}),
        language,
        explanationStyle,
      }),
    onSuccess: (c) => onCreated(c._id),
    onError: form.setError,
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New conversation"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { form.clear(); create.mutate(); }} loading={create.isPending}>Start</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={form.banner(['title', 'documents', 'course'])} />
        <Field label="Title (optional)" htmlFor="conv-title" error={form.field('title')}>
          <Input id="conv-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Thermodynamics doubts" />
        </Field>
        <Field label="Answer from" htmlFor="conv-mode">
          <Select id="conv-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="general">General knowledge</option>
            <option value="documents">My documents</option>
            <option value="course">A course</option>
          </Select>
        </Field>
        {mode === 'documents' && (
          <Field label="Documents" error={form.field('documents')}>
            <DocumentPicker value={documents} onChange={setDocuments} />
          </Field>
        )}
        {mode === 'course' && (
          <Field label="Course" htmlFor="conv-course" error={form.field('course')}>
            <Select id="conv-course" value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="">Select a course</option>
              {courses.data?.items.map((c) => (
                <option key={c._id} value={c._id}>{c.title}</option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Language" htmlFor="conv-lang">
            <Select id="conv-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="pa">Punjabi</option>
            </Select>
          </Field>
          <Field label="Explanation style" htmlFor="conv-style">
            <Select id="conv-style" value={explanationStyle} onChange={(e) => setStyle(e.target.value)}>
              <option value="default">Standard</option>
              <option value="beginner">Beginner friendly</option>
              <option value="simple_english">Simple English</option>
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function SettingsModal({ open, onClose, conversation }: { open: boolean; onClose: () => void; conversation: ConversationDetail['conversation'] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const initialDocs = (conversation.documents as unknown[]).map((d) => (typeof d === 'string' ? d : (d as { _id: string })._id));
  const [title, setTitle] = useState(conversation.title);
  const [language, setLanguage] = useState<string>(conversation.language);
  const [explanationStyle, setStyle] = useState<string>(conversation.explanationStyle);
  const [documents, setDocuments] = useState<string[]>(initialDocs);
  const form = useFormError();
  const save = useMutation({
    mutationFn: () =>
      api.patch(`/tutor/conversations/${conversation._id}`, {
        title,
        language,
        explanationStyle,
        ...(conversation.mode === 'documents' ? { documents } : {}),
      }),
    onSuccess: () => {
      toast('Conversation updated');
      qc.invalidateQueries({ queryKey: ['conversation', conversation._id] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
      onClose();
    },
    onError: form.setError,
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Conversation settings"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending}>Save</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={form.banner(['title'])} />
        <Field label="Title" htmlFor="set-title" error={form.field('title')}>
          <Input id="set-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Language" htmlFor="set-lang">
            <Select id="set-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="pa">Punjabi</option>
            </Select>
          </Field>
          <Field label="Explanation style" htmlFor="set-style">
            <Select id="set-style" value={explanationStyle} onChange={(e) => setStyle(e.target.value)}>
              <option value="default">Standard</option>
              <option value="beginner">Beginner friendly</option>
              <option value="simple_english">Simple English</option>
            </Select>
          </Field>
        </div>
        {conversation.mode === 'documents' && (
          <Field label="Documents in scope">
            <DocumentPicker value={documents} onChange={setDocuments} />
          </Field>
        )}
      </div>
    </Modal>
  );
}
