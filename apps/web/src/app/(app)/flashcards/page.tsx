'use client';

import type { Flashcard } from '@asp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Pencil, Plus, Sparkles, Star, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DocumentSelect, SyllabusSelect } from '@/components/source-pickers';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorAlert, Field, Input, LinkButton, Loading, Modal, PageHeader, Pagination, Select, Skeleton, Textarea } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import type { Deck, ReviewStat } from '@/lib/types';
import { useFormError } from '@/lib/use-form-error';

function FlashcardsInner() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [deck, setDeck] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Flashcard | 'new' | null>(null);
  const [generateOpen, setGenerateOpen] = useState(!!params.get('generateFrom'));

  const decks = useQuery({ queryKey: ['flashcard-decks'], queryFn: () => api.get<Deck[]>('/flashcards/decks') });
  const cards = useQuery({
    queryKey: ['flashcards', deck, page],
    queryFn: () => api.list<Flashcard>('/flashcards', { deck, page, limit: 20 }),
    placeholderData: keepPreviousData,
  });
  const stats = useQuery({ queryKey: ['flashcard-stats'], queryFn: () => api.get<ReviewStat[]>('/flashcards/stats', { days: 30 }) });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['flashcards'] });
    qc.invalidateQueries({ queryKey: ['flashcard-decks'] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/flashcards/${id}`),
    onSuccess: () => {
      toast('Card deleted');
      invalidate();
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const bookmark = useMutation({
    mutationFn: (c: Flashcard) => api.patch(`/flashcards/${c._id}`, { isBookmarked: !c.isBookmarked }),
    onSuccess: invalidate,
  });

  const totalDue = decks.data?.reduce((s, d) => s + d.due, 0) ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Flashcards"
        description="Spaced repetition schedules each card right before you’d forget it."
        actions={
          <>
            <Button variant="secondary" onClick={() => setGenerateOpen(true)}>
              <Sparkles className="size-4" /> Generate with AI
            </Button>
            <Button variant="secondary" onClick={() => setEditing('new')}>
              <Plus className="size-4" /> New card
            </Button>
            <LinkButton href="/flashcards/review">Review {totalDue ? `(${totalDue} due)` : ''}</LinkButton>
          </>
        }
      />

      <ErrorAlert error={decks.error} onRetry={() => decks.refetch()} />
      {decks.isPending ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28" />)}
        </div>
      ) : decks.data && decks.data.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {decks.data.map((d) => (
            <Card key={d.deck} className={`p-4 ${deck === d.deck ? 'ring-2 ring-indigo-500' : ''}`}>
              <button className="w-full text-left" onClick={() => { setDeck(deck === d.deck ? '' : d.deck); setPage(1); }}>
                <p className="truncate font-semibold text-slate-900">{d.deck}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {d.total} cards · {d.mastered} mastered
                </p>
              </button>
              <div className="mt-3 flex items-center justify-between">
                <Badge tone={d.due ? 'amber' : 'green'}>{d.due ? `${d.due} due` : 'Up to date'}</Badge>
                {d.due > 0 && (
                  <Link href={`/flashcards/review?deck=${encodeURIComponent(d.deck)}`} className="text-xs font-medium text-indigo-600 hover:underline">
                    Review
                  </Link>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Layers className="size-8" />}
          title="No flashcards yet"
          description="Create cards yourself or generate them from a document or chapter."
          action={<Button onClick={() => setGenerateOpen(true)}>Generate cards</Button>}
        />
      )}

      {decks.data && decks.data.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title={deck ? `Cards in “${deck}”` : 'All cards'} action={deck && <button className="text-xs text-indigo-600" onClick={() => setDeck('')}>Show all</button>} />
            {cards.isPending ? (
              <Loading />
            ) : (
              <ul className="divide-y divide-slate-100">
                {cards.data?.items.map((c) => (
                  <li key={c._id} className="flex items-start gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{c.front}</p>
                      <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{c.back}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {c.deck} · next review {formatDate(c.srs.dueAt)}
                      </p>
                    </div>
                    <button onClick={() => bookmark.mutate(c)} aria-label={c.isBookmarked ? 'Unstar' : 'Star'} className="p-1 text-slate-400 hover:text-amber-500">
                      <Star className={`size-4 ${c.isBookmarked ? 'fill-amber-400 text-amber-500' : ''}`} />
                    </button>
                    <button onClick={() => setEditing(c)} aria-label="Edit" className="p-1 text-slate-400 hover:text-slate-700">
                      <Pencil className="size-4" />
                    </button>
                    <button onClick={() => confirm('Delete this card?') && remove.mutate(c._id)} aria-label="Delete" className="p-1 text-slate-400 hover:text-red-600">
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {cards.data && (
              <div className="px-5 pb-4">
                <Pagination page={page} totalPages={cards.data.pagination.totalPages} onChange={setPage} />
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Reviews, last 30 days" />
            <div className="h-64 p-4">
              {stats.data && stats.data.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.data}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} fontSize={11} />
                    <YAxis allowDecimals={false} fontSize={11} width={28} />
                    <Tooltip />
                    <Bar dataKey="reviews" fill="#6366f1" radius={[4, 4, 0, 0]} name="Reviews" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-sm text-slate-500">No reviews yet.</p>
              )}
            </div>
          </Card>
        </div>
      )}

      <CardModal
        card={editing}
        decks={decks.data?.map((d) => d.deck) ?? []}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          invalidate();
        }}
      />
      <GenerateModal open={generateOpen} onClose={() => setGenerateOpen(false)} initialDocument={params.get('generateFrom') ?? ''} onDone={invalidate} />
    </div>
  );
}

function CardModal({ card, decks, onClose, onSaved }: { card: Flashcard | 'new' | null; decks: string[]; onClose: () => void; onSaved: () => void }) {
  const editing = card && card !== 'new' ? card : null;
  const key = card === null ? 'closed' : editing ? editing._id : 'new';
  return card ? <CardForm key={key} editing={editing} decks={decks} onClose={onClose} onSaved={onSaved} /> : null;
}

function CardForm({ editing, decks, onClose, onSaved }: { editing: Flashcard | null; decks: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [front, setFront] = useState(editing?.front ?? '');
  const [back, setBack] = useState(editing?.back ?? '');
  const [deck, setDeck] = useState(editing?.deck ?? decks[0] ?? 'General');
  const [explanation, setExplanation] = useState(editing?.explanation ?? '');
  const form = useFormError();
  const save = useMutation({
    mutationFn: () => {
      const body = { front, back, deck, ...(explanation.trim() ? { explanation } : {}) };
      return editing ? api.patch(`/flashcards/${editing._id}`, body) : api.post('/flashcards', body);
    },
    onSuccess: () => {
      toast(editing ? 'Card updated' : 'Card created');
      onSaved();
    },
    onError: form.setError,
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? 'Edit card' : 'New card'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { form.clear(); save.mutate(); }} loading={save.isPending}>Save</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={form.banner(['front', 'back', 'deck', 'explanation'])} />
        <Field label="Deck" htmlFor="fc-deck" error={form.field('deck')}>
          <Input id="fc-deck" list="deck-options" value={deck} onChange={(e) => setDeck(e.target.value)} />
          <datalist id="deck-options">
            {decks.map((d) => <option key={d} value={d} />)}
          </datalist>
        </Field>
        <Field label="Front (question)" htmlFor="fc-front" error={form.field('front')}>
          <Textarea id="fc-front" rows={2} value={front} onChange={(e) => setFront(e.target.value)} />
        </Field>
        <Field label="Back (answer)" htmlFor="fc-back" error={form.field('back')}>
          <Textarea id="fc-back" rows={3} value={back} onChange={(e) => setBack(e.target.value)} />
        </Field>
        <Field label="Explanation (optional)" htmlFor="fc-exp" error={form.field('explanation')}>
          <Textarea id="fc-exp" rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function GenerateModal({ open, onClose, initialDocument, onDone }: { open: boolean; onClose: () => void; initialDocument: string; onDone: () => void }) {
  const toast = useToast();
  const [type, setType] = useState<'document' | 'chapter' | 'text'>('document');
  const [document, setDocument] = useState(initialDocument);
  const [syllabus, setSyllabus] = useState({ course: '', subject: '', chapter: '' });
  const [text, setText] = useState('');
  const [count, setCount] = useState(10);
  const [deck, setDeck] = useState('');
  const [language, setLanguage] = useState('en');
  const form = useFormError();
  const gen = useMutation({
    mutationFn: () =>
      api.post<{ deck: string; created: number }>('/flashcards/generate', {
        source: { type, ...(type === 'document' ? { document } : type === 'chapter' ? { chapter: syllabus.chapter } : { text }) },
        count,
        ...(deck.trim() ? { deck: deck.trim() } : {}),
        language,
      }),
    onSuccess: (r) => {
      toast(`Created ${r.created} cards in “${r.deck}”`);
      onDone();
      onClose();
    },
    onError: form.setError,
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate flashcards"
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { form.clear(); gen.mutate(); }} loading={gen.isPending}>
            <Sparkles className="size-4" /> Generate
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={form.banner(['source.document', 'source.chapter', 'source.text', 'count', 'deck'])} />
        <Field label="From" htmlFor="gen-type">
          <Select id="gen-type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="document">A document</option>
            <option value="chapter">A course chapter</option>
            <option value="text">Pasted text</option>
          </Select>
        </Field>
        {type === 'document' && <DocumentSelect value={document} onChange={setDocument} error={form.field('source.document')} />}
        {type === 'chapter' && <SyllabusSelect {...syllabus} onChange={setSyllabus} needChapter errors={{ chapter: form.field('source.chapter') }} />}
        {type === 'text' && (
          <Field label="Text" htmlFor="gen-text" error={form.field('source.text')} hint="At least 50 characters.">
            <Textarea id="gen-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Number of cards" htmlFor="gen-count" error={form.field('count')}>
            <Input id="gen-count" type="number" min={1} max={40} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          </Field>
          <Field label="Deck (optional)" htmlFor="gen-deck" error={form.field('deck')}>
            <Input id="gen-deck" value={deck} onChange={(e) => setDeck(e.target.value)} />
          </Field>
          <Field label="Language" htmlFor="gen-lang">
            <Select id="gen-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="pa">Punjabi</option>
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

export default function FlashcardsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FlashcardsInner />
    </Suspense>
  );
}
