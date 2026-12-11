'use client';

import type { Id, PublishStatus, StudyMaterial } from '@asp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronRight, FileText, Link2, Pencil, Plus, StickyNote, Trash2, Video } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { CourseForm, type CourseDetail } from '@/components/course-form';
import { RequirePermission } from '@/components/guard';
import { Alert, Badge, Button, Card, Checkbox, ErrorState, Field, Input, Modal, PageHeader, Select, Spinner, StatusBadge, Textarea, useConfirm, useToast } from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useGet } from '@/lib/hooks';
import type { ChapterRow } from '@/lib/types';

interface TreeMaterial extends Omit<StudyMaterial, 'content'> {
  status?: PublishStatus;
}
interface TreeChapter extends ChapterRow {
  materials: TreeMaterial[];
}
interface TreeSubject {
  _id: Id;
  name: string;
  description?: string;
  order: number;
  chapters: TreeChapter[];
}
interface Curriculum {
  course: { _id: Id; title: string; status: PublishStatus };
  subjects: TreeSubject[];
}

type Editing =
  | { kind: 'subject'; parent: Id; item?: TreeSubject }
  | { kind: 'chapter'; parent: Id; item?: TreeChapter }
  | { kind: 'material'; parent: Id; item?: TreeMaterial }
  | null;

export default function CourseDetailPage() {
  return (
    <RequirePermission anyOf={['catalog:read']}>
      <CourseDetailView />
    </RequirePermission>
  );
}

function CourseDetailView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const course = useGet<CourseDetail>(['course', id], `/courses/${id}`);
  const tree = useGet<Curriculum>(['course', id, 'curriculum'], `/courses/${id}/curriculum`);
  const [editCourse, setEditCourse] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const manage = can('catalog:manage');
  const refresh = () => void qc.invalidateQueries({ queryKey: ['course', id] });

  if (course.isLoading) return <Spinner />;
  if (course.error || !course.data) return <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  const c = course.data;

  async function setStatus(status: PublishStatus) {
    try {
      await api.patch(`/courses/${id}`, { status });
      toast.success(`Course ${status}`);
      refresh();
      void qc.invalidateQueries({ queryKey: ['courses'] });
    } catch (e) {
      toast.error(e);
    }
  }

  async function deleteCourse() {
    if (!(await confirm({ title: 'Delete course?', message: `“${c.title}” and its subjects, chapters and materials will be removed.`, confirmLabel: 'Delete course' }))) return;
    try {
      await api.delete(`/courses/${id}`);
      toast.success('Course deleted');
      void qc.invalidateQueries({ queryKey: ['courses'] });
      router.push('/catalog/courses');
    } catch (e) {
      toast.error(e);
    }
  }

  async function remove(path: string, label: string) {
    if (!(await confirm({ title: `Delete ${label}?`, message: 'This cannot be undone.', confirmLabel: 'Delete' }))) return;
    try {
      await api.delete(path);
      toast.success('Deleted');
      refresh();
    } catch (e) {
      toast.error(e);
    }
  }

  /** Swaps two siblings by rewriting their order values. */
  async function move(base: string, items: { _id: Id }[], index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= items.length) return;
    const reordered = [...items];
    [reordered[index], reordered[j]] = [reordered[j]!, reordered[index]!];
    try {
      await Promise.all(reordered.map((it, i) => api.patch(`${base}/${it._id}`, { order: i })));
      refresh();
    } catch (e) {
      toast.error(e);
    }
  }

  const Order = ({ base, items, index }: { base: string; items: { _id: Id }[]; index: number }) =>
    manage ? (
      <span className="inline-flex">
        <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" disabled={index === 0} onClick={() => void move(base, items, index, -1)} aria-label="Move up">
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button type="button" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" disabled={index === items.length - 1} onClick={() => void move(base, items, index, 1)} aria-label="Move down">
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      </span>
    ) : null;

  const Actions = ({ onEdit, onDelete, children }: { onEdit: () => void; onDelete: () => void; children?: ReactNode }) =>
    manage ? (
      <span className="inline-flex items-center gap-0.5">
        {children}
        <button type="button" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onEdit} aria-label="Edit">
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button type="button" className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={onDelete} aria-label="Delete">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </span>
    ) : null;

  const materialIcon = { note: StickyNote, document: FileText, video: Video, link: Link2 };

  return (
    <>
      <Link href="/catalog/courses" className="mb-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" /> All courses
      </Link>
      <PageHeader
        title={c.title}
        description={c.description?.slice(0, 200)}
        actions={
          <>
            <StatusBadge status={c.status} />
            {can('catalog:publish') && c.status !== 'published' && <Button onClick={() => void setStatus('published')}>Publish</Button>}
            {can('catalog:publish') && c.status === 'published' && (
              <Button variant="secondary" onClick={() => void setStatus('draft')}>
                Unpublish
              </Button>
            )}
            {can('catalog:publish') && c.status !== 'archived' && (
              <Button variant="secondary" onClick={() => void setStatus('archived')}>
                Archive
              </Button>
            )}
            {manage && (
              <Button variant="secondary" onClick={() => setEditCourse(true)}>
                Edit details
              </Button>
            )}
            {manage && (
              <Button variant="danger" onClick={() => void deleteCourse()}>
                Delete
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2 text-xs text-slate-600">
        <Badge>{c.level}</Badge>
        <Badge>{c.language.toUpperCase()}</Badge>
        <Badge tone={c.visibility === 'public' ? 'indigo' : 'gray'}>{c.visibility}</Badge>
        {c.examinations?.map((e) => (typeof e === 'object' ? <Badge key={e._id} tone="blue">{e.name}</Badge> : null))}
        {c.tags.map((t) => (
          <Badge key={t}>#{t}</Badge>
        ))}
      </div>

      <Card
        title="Curriculum"
        actions={
          manage && (
            <Button size="sm" onClick={() => setEditing({ kind: 'subject', parent: id })}>
              <Plus className="h-3.5 w-3.5" /> Subject
            </Button>
          )
        }
        padded={false}
      >
        {tree.isLoading ? (
          <Spinner />
        ) : tree.error ? (
          <ErrorState error={tree.error} />
        ) : !tree.data?.subjects.length ? (
          <div className="p-8 text-center text-sm text-slate-500">No subjects yet. Add the first subject to start building the curriculum.</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {tree.data.subjects.map((s, si, subjects) => (
              <li key={s._id} className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setCollapsed((x) => ({ ...x, [s._id]: !x[s._id] }))} className="text-slate-400">
                    {collapsed[s._id] ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  <span className="font-semibold text-slate-900">{s.name}</span>
                  <span className="text-xs text-slate-400">{s.chapters.length} chapters</span>
                  <span className="ml-auto inline-flex items-center gap-1">
                    <Order base="/subjects" items={subjects} index={si} />
                    <Actions onEdit={() => setEditing({ kind: 'subject', parent: id, item: s })} onDelete={() => void remove(`/subjects/${s._id}`, `subject “${s.name}”`)}>
                      <Button size="sm" variant="ghost" onClick={() => setEditing({ kind: 'chapter', parent: s._id })}>
                        <Plus className="h-3.5 w-3.5" /> Chapter
                      </Button>
                    </Actions>
                  </span>
                </div>
                {!collapsed[s._id] && (
                  <ul className="ml-6 mt-1 space-y-1 border-l border-slate-200 pl-3">
                    {s.chapters.map((ch, ci, chapters) => (
                      <li key={ch._id} className="rounded-md py-1">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-medium text-slate-800">{ch.title}</span>
                          {ch.status && ch.status !== 'published' && <StatusBadge status={ch.status} />}
                          <span className="text-xs text-slate-400">{ch.estimatedMinutes} min</span>
                          <span className="ml-auto inline-flex items-center gap-1">
                            <Order base="/chapters" items={chapters} index={ci} />
                            <Actions onEdit={() => setEditing({ kind: 'chapter', parent: s._id, item: ch })} onDelete={() => void remove(`/chapters/${ch._id}`, `chapter “${ch.title}”`)}>
                              <Button size="sm" variant="ghost" onClick={() => setEditing({ kind: 'material', parent: ch._id })}>
                                <Plus className="h-3.5 w-3.5" /> Material
                              </Button>
                            </Actions>
                          </span>
                        </div>
                        {ch.materials.length > 0 && (
                          <ul className="ml-4 mt-1 space-y-0.5">
                            {ch.materials.map((m, mi, mats) => {
                              const Icon = materialIcon[m.type] ?? FileText;
                              return (
                                <li key={m._id} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm text-slate-600 hover:bg-slate-50">
                                  <Icon className="h-3.5 w-3.5 text-slate-400" />
                                  {m.title}
                                  {m.status && m.status !== 'published' && <StatusBadge status={m.status} />}
                                  <span className="ml-auto inline-flex items-center gap-1">
                                    <Order base="/materials" items={mats} index={mi} />
                                    <Actions onEdit={() => setEditing({ kind: 'material', parent: ch._id, item: m })} onDelete={() => void remove(`/materials/${m._id}`, `material “${m.title}”`)} />
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {editCourse && <CourseForm course={c} onClose={() => setEditCourse(false)} />}
      {editing && <NodeForm editing={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </>
  );
}

function NodeForm({ editing, onClose, onSaved }: { editing: NonNullable<Editing>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { can } = useAuth();
  const item = editing.item as (TreeSubject & TreeChapter & TreeMaterial) | undefined;
  const material = useGet<StudyMaterial & { status?: PublishStatus }>(['material', item?._id], `/materials/${item?._id}`, undefined, editing.kind === 'material' && !!item);
  const [form, setForm] = useState<Record<string, string | boolean>>({
    name: item?.name ?? '',
    title: item?.title ?? '',
    description: item?.description ?? '',
    order: String(item?.order ?? ''),
    estimatedMinutes: String(item?.estimatedMinutes ?? 30),
    topics: (item?.topics ?? []).join(', '),
    status: item?.status ?? 'draft',
    type: item?.type ?? 'note',
    url: item?.url ?? '',
    document: item?.document ?? '',
    isDownloadable: item?.isDownloadable ?? false,
    content: '',
  });
  const [loadedContent, setLoadedContent] = useState(false);
  if (material.data && !loadedContent) {
    setLoadedContent(true);
    setForm((f) => ({ ...f, content: material.data?.content ?? '' }));
  }
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const s = (k: string) => String(form[k] ?? '');
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const order = s('order') === '' ? undefined : Number(s('order'));
  // Without catalog:publish, content can only be saved as a draft.
  const statusOptions: PublishStatus[] = can('catalog:publish') ? ['draft', 'published', 'archived'] : ['draft'];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      if (editing.kind === 'subject') {
        const body = clean({ name: s('name'), description: s('description'), order });
        if (item) await api.patch(`/subjects/${item._id}`, body);
        else await api.post(`/courses/${editing.parent}/subjects`, body);
      } else if (editing.kind === 'chapter') {
        const body = clean({
          title: s('title'),
          description: s('description'),
          order,
          estimatedMinutes: Number(s('estimatedMinutes')) || 0,
          topics: s('topics')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          status: s('status'),
        });
        if (item) await api.patch(`/chapters/${item._id}`, body);
        else await api.post(`/subjects/${editing.parent}/chapters`, body);
      } else {
        const type = s('type');
        const body = clean({
          title: s('title'),
          type: item ? undefined : type,
          content: type === 'note' ? s('content') : undefined,
          url: type === 'video' || type === 'link' ? s('url') : undefined,
          document: type === 'document' ? s('document') : undefined,
          isDownloadable: Boolean(form.isDownloadable),
          order,
          status: s('status'),
        });
        if (item) await api.patch(`/materials/${item._id}`, body);
        else await api.post(`/chapters/${editing.parent}/materials`, body);
      }
      toast.success('Saved');
      onSaved();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const title = `${item ? 'Edit' : 'New'} ${editing.kind}`;
  return (
    <Modal
      open
      onClose={onClose}
      size={editing.kind === 'material' ? 'lg' : 'md'}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="node-form" loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <form id="node-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {error && !Object.keys(errors).length && (
          <div className="sm:col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
        {editing.kind === 'subject' ? (
          <Field label="Name" error={errors.name} className="sm:col-span-2">
            <Input required value={s('name')} onChange={set('name')} />
          </Field>
        ) : (
          <Field label="Title" error={errors.title} className="sm:col-span-2">
            <Input required value={s('title')} onChange={set('title')} />
          </Field>
        )}
        {editing.kind !== 'material' && (
          <Field label="Description" error={errors.description} className="sm:col-span-2">
            <Textarea rows={3} value={s('description')} onChange={set('description')} />
          </Field>
        )}
        {editing.kind === 'chapter' && (
          <>
            <Field label="Topics" error={errors.topics} hint="Comma separated" className="sm:col-span-2">
              <Input value={s('topics')} onChange={set('topics')} />
            </Field>
            <Field label="Estimated minutes" error={errors.estimatedMinutes}>
              <Input type="number" min={0} value={s('estimatedMinutes')} onChange={set('estimatedMinutes')} />
            </Field>
          </>
        )}
        {editing.kind === 'material' && (
          <>
            <Field label="Type" error={errors.type}>
              <Select value={s('type')} onChange={set('type')} disabled={!!item}>
                <option value="note">Note (markdown)</option>
                <option value="video">Video</option>
                <option value="link">Link</option>
                <option value="document">Uploaded document</option>
              </Select>
            </Field>
            {s('type') === 'note' && (
              <Field label="Content (markdown)" error={errors.content} className="sm:col-span-2">
                <Textarea rows={10} className="font-mono text-xs" value={s('content')} onChange={set('content')} disabled={!!item && material.isLoading} />
              </Field>
            )}
            {(s('type') === 'video' || s('type') === 'link') && (
              <Field label="URL" error={errors.url} className="sm:col-span-2">
                <Input type="url" required value={s('url')} onChange={set('url')} placeholder="https://" />
              </Field>
            )}
            {s('type') === 'document' && (
              <Field label="Document id" error={errors.document} hint="Id of a processed document visible to the course" className="sm:col-span-2">
                <Input required value={s('document')} onChange={set('document')} />
              </Field>
            )}
            <div className="flex items-end">
              <Checkbox label="Downloadable" checked={Boolean(form.isDownloadable)} onChange={(v) => setForm((f) => ({ ...f, isDownloadable: v }))} />
            </div>
          </>
        )}
        <Field label="Order" error={errors.order} hint="Lower numbers come first">
          <Input type="number" min={0} value={s('order')} onChange={set('order')} />
        </Field>
        {editing.kind !== 'subject' && (
          <Field label="Status" error={errors.status}>
            <Select value={s('status')} onChange={set('status')}>
              {[...new Set([...(item?.status ? [item.status] : []), ...statusOptions])].map((st) => (
                <option key={st} value={st} disabled={!statusOptions.includes(st)}>
                  {st}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </form>
    </Modal>
  );
}
