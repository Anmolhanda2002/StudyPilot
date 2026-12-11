'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bookmark, BookmarkCheck, CheckCircle2, ChevronDown, Circle, FileText, Link2, PlayCircle, StickyNote } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Markdown } from '@/components/markdown';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorAlert, Loading, Modal, PageHeader, ProgressBar } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatMinutes } from '@/lib/format';
import { DownloadButton } from '@/components/download-button';
import type { CourseDetail, Curriculum, CurriculumMaterial, MaterialDetail } from '@/lib/types';

const MATERIAL_ICON = { note: StickyNote, document: FileText, video: PlayCircle, link: Link2 };

export default function CourseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const [material, setMaterial] = useState<string | null>(null);

  const course = useQuery({ queryKey: ['course', id], queryFn: () => api.get<CourseDetail>(`/courses/${id}`) });
  const curriculum = useQuery({ queryKey: ['curriculum', id], queryFn: () => api.get<Curriculum>(`/courses/${id}/curriculum`) });

  const toggle = useMutation({
    mutationFn: ({ path, on }: { path: string; on: boolean }) => (on ? api.post(path) : api.delete(path)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['curriculum', id] }),
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  if (course.isPending || curriculum.isPending) return <Loading />;
  if (course.isError) return <ErrorAlert error={course.error} onRetry={() => course.refetch()} />;
  const c = course.data;
  const cur = curriculum.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone="indigo" className="capitalize">{c.level}</Badge>
            {c.examinations.map((e) => (
              <Badge key={e._id}>{e.shortName ?? e.name}</Badge>
            ))}
            <span>
              {c.subjectCount} subjects · {c.chapterCount} chapters
            </span>
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {c.description && (
            <Card className="p-5">
              <p className="whitespace-pre-line text-sm text-slate-700">{c.description}</p>
            </Card>
          )}
          <ErrorAlert error={curriculum.error} onRetry={() => curriculum.refetch()} />
          {cur && cur.subjects.length === 0 && <EmptyState title="No content yet" description="The curriculum for this course is being prepared." />}
          {cur?.subjects.map((s) => {
            const expanded = openSubject === s._id || (openSubject === null && s === cur.subjects[0]);
            const done = s.chapters.filter((ch) => ch.completed).length;
            return (
              <Card key={s._id}>
                <button
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                  onClick={() => setOpenSubject(expanded ? '' : s._id)}
                  aria-expanded={expanded}
                >
                  <div>
                    <h2 className="font-semibold text-slate-900">{s.name}</h2>
                    <p className="text-xs text-slate-500">
                      {done}/{s.chapters.length} chapters complete
                    </p>
                  </div>
                  <ChevronDown className={clsx('size-5 text-slate-400 transition', expanded && 'rotate-180')} />
                </button>
                {expanded && (
                  <div className="divide-y divide-slate-100 border-t border-slate-100">
                    {s.chapters.length === 0 && <p className="px-5 py-4 text-sm text-slate-500">No chapters published yet.</p>}
                    {s.chapters.map((ch) => (
                      <div key={ch._id} className="px-5 py-4">
                        <div className="flex items-start gap-3">
                          <button
                            onClick={() => toggle.mutate({ path: `/chapters/${ch._id}/complete`, on: !ch.completed })}
                            aria-label={ch.completed ? 'Mark chapter incomplete' : 'Mark chapter complete'}
                            className="mt-0.5 text-slate-400 hover:text-emerald-600"
                          >
                            {ch.completed ? <CheckCircle2 className="size-5 text-emerald-600" /> : <Circle className="size-5" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className={clsx('font-medium', ch.completed ? 'text-slate-500' : 'text-slate-900')}>{ch.title}</p>
                            <p className="text-xs text-slate-500">{formatMinutes(ch.estimatedMinutes)}</p>
                            {ch.materials.length > 0 && (
                              <ul className="mt-2 space-y-1">
                                {ch.materials.map((m) => (
                                  <MaterialRow
                                    key={m._id}
                                    m={m}
                                    onOpen={() => setMaterial(m._id)}
                                    onToggle={(flag, on) => toggle.mutate({ path: `/materials/${m._id}/${flag}`, on })}
                                  />
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Your progress" />
            <div className="space-y-3 p-5">
              <div className="flex items-end justify-between">
                <span className="text-3xl font-semibold text-slate-900">{cur?.progress.progressPercent ?? 0}%</span>
                <span className="text-sm text-slate-500">
                  {cur?.progress.completedChapters ?? 0}/{cur?.progress.totalChapters ?? 0} chapters
                </span>
              </div>
              <ProgressBar value={cur?.progress.progressPercent ?? 0} />
              <p className="text-xs text-slate-500">{formatMinutes(cur?.progress.studyMinutes ?? 0)} studied</p>
            </div>
          </Card>
          {c.instructors.length > 0 && (
            <Card>
              <CardHeader title="Instructors" />
              <ul className="space-y-2 p-5">
                {c.instructors.map((i) => (
                  <li key={i._id} className="flex items-center gap-2 text-sm text-slate-700">
                    <span className="flex size-7 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold">{i.name[0]}</span>
                    {i.name}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
      <MaterialModal id={material} onClose={() => setMaterial(null)} />
    </div>
  );
}

function MaterialRow({ m, onOpen, onToggle }: { m: CurriculumMaterial; onOpen: () => void; onToggle: (flag: 'complete' | 'bookmark', on: boolean) => void }) {
  const Icon = MATERIAL_ICON[m.type] ?? FileText;
  return (
    <li className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50">
      <Icon className="size-4 shrink-0 text-slate-400" />
      <button onClick={onOpen} className={clsx('min-w-0 flex-1 truncate text-left text-sm hover:text-indigo-700', m.completed ? 'text-slate-400 line-through' : 'text-slate-700')}>
        {m.title}
      </button>
      <button onClick={() => onToggle('bookmark', !m.bookmarked)} aria-label={m.bookmarked ? 'Remove bookmark' : 'Bookmark'} className="text-slate-400 hover:text-indigo-600">
        {m.bookmarked ? <BookmarkCheck className="size-4 text-indigo-600" /> : <Bookmark className="size-4" />}
      </button>
      <button onClick={() => onToggle('complete', !m.completed)} aria-label={m.completed ? 'Mark incomplete' : 'Mark complete'} className="text-slate-400 hover:text-emerald-600">
        {m.completed ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Circle className="size-4" />}
      </button>
    </li>
  );
}

function MaterialModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['material', id], queryFn: () => api.get<MaterialDetail>(`/materials/${id}`), enabled: !!id });
  const m = q.data;
  return (
    <Modal open={!!id} onClose={onClose} title={m?.title ?? 'Material'} wide>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorAlert error={q.error} />
      ) : m ? (
        <div className="space-y-4">
          {m.type === 'note' && (m.content ? <Markdown>{m.content}</Markdown> : <p className="text-sm text-slate-500">This note is empty.</p>)}
          {(m.type === 'video' || m.type === 'link') && m.url && (
            <a href={m.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:underline">
              <Link2 className="size-4" /> Open {m.type === 'video' ? 'video' : 'link'}
            </a>
          )}
          {m.type === 'document' && m.document && (
            <div className="rounded-lg border border-slate-200 p-4 text-sm">
              <p className="font-medium text-slate-900">{m.document.title}</p>
              <p className="text-slate-500">{m.document.pageCount ? `${m.document.pageCount} pages` : m.document.mimeType}</p>
              {m.isDownloadable && <DownloadButton documentId={m.document._id} fileName={m.document.title} />}
            </div>
          )}
          {m.aiSummary && (
            <div className="rounded-lg bg-indigo-50 p-4">
              <p className="mb-2 text-xs font-semibold uppercase text-indigo-700">AI summary</p>
              <Markdown>{m.aiSummary}</Markdown>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
