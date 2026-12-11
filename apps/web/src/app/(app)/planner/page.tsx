'use client';

import type { StudyPlan } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus, RefreshCw, SkipForward, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Markdown } from '@/components/markdown';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorAlert, Field, Input, Loading, Modal, PageHeader, ProgressBar, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatMinutes, isoDay, utcDay } from '@/lib/format';
import type { PlanDetail, Session } from '@/lib/types';
import { useFormError } from '@/lib/use-form-error';

const TYPE_TONE = { study: 'indigo', revision: 'blue', practice_test: 'amber', break: 'slate' } as const;

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export default function PlannerPage() {
  const [planId, setPlanId] = useState<string>('');
  const [generateOpen, setGenerateOpen] = useState(false);
  const plans = useQuery({ queryKey: ['study-plans'], queryFn: () => api.list<StudyPlan>('/study-plans', { limit: 50 }) });

  useEffect(() => {
    if (!planId && plans.data?.items.length) setPlanId((plans.data.items.find((p) => p.status === 'active') ?? plans.data.items[0]!)._id);
  }, [plans.data, planId]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Study planner"
        description="A day-by-day schedule built around your exam date, weak topics and available hours."
        actions={
          <>
            {plans.data && plans.data.items.length > 1 && (
              <Select value={planId} onChange={(e) => setPlanId(e.target.value)} className="w-56" aria-label="Select plan">
                {plans.data.items.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.title} {p.status !== 'active' ? `(${p.status})` : ''}
                  </option>
                ))}
              </Select>
            )}
            <Button onClick={() => setGenerateOpen(true)}>
              <Sparkles className="size-4" /> New plan
            </Button>
          </>
        }
      />
      <ErrorAlert error={plans.error} onRetry={() => plans.refetch()} />
      {plans.isPending ? (
        <Loading />
      ) : plans.data?.items.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-8" />}
          title="No study plan yet"
          description="Tell us your exam date and subjects; we’ll build a balanced schedule with revision and practice tests."
          action={<Button onClick={() => setGenerateOpen(true)}>Generate a plan</Button>}
        />
      ) : planId ? (
        <PlanView key={planId} id={planId} onDeleted={() => setPlanId('')} />
      ) : null}
      <GenerateModal open={generateOpen} onClose={() => setGenerateOpen(false)} onCreated={(id) => { setPlanId(id); setGenerateOpen(false); }} />
    </div>
  );
}

function PlanView({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [weekStart, setWeekStart] = useState(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [reschedule, setReschedule] = useState<Session | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const from = isoDay(weekStart);
  const to = isoDay(addDays(weekStart, 6));

  const plan = useQuery({ queryKey: ['study-plan', id], queryFn: () => api.get<PlanDetail>(`/study-plans/${id}`) });
  const sessions = useQuery({
    queryKey: ['study-sessions', id, from],
    queryFn: () => api.get<Session[]>('/study-sessions', { plan: id, from: `${from}T00:00:00.000Z`, to: `${to}T23:59:59.999Z` }),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['study-sessions', id] });
    qc.invalidateQueries({ queryKey: ['study-plan', id] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const update = useMutation({
    mutationFn: ({ sid, body }: { sid: string; body: Record<string, unknown> }) => api.patch(`/study-sessions/${sid}`, body),
    onSuccess: refresh,
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const remove = useMutation({
    mutationFn: (sid: string) => api.delete(`/study-sessions/${sid}`),
    onSuccess: refresh,
  });
  const rebalance = useMutation({
    mutationFn: () => api.post<{ moved: number }>(`/study-plans/${id}/rebalance`),
    onSuccess: (r) => {
      toast(r.moved ? `Rescheduled ${r.moved} missed session${r.moved === 1 ? '' : 's'}` : 'Nothing to rebalance: no missed sessions');
      refresh();
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });
  const deletePlan = useMutation({
    mutationFn: () => api.delete(`/study-plans/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-plans'] });
      onDeleted();
    },
  });
  const setStatus = useMutation({
    mutationFn: (status: string) => api.patch(`/study-plans/${id}`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-plans'] });
      refresh();
    },
  });

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => isoDay(addDays(weekStart, i))), [weekStart]);
  const byDay = useMemo(() => {
    const m = new Map<string, Session[]>();
    for (const s of sessions.data ?? []) {
      const k = utcDay(s.date);
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return m;
  }, [sessions.data]);

  if (plan.isPending) return <Loading />;
  if (plan.isError) return <ErrorAlert error={plan.error} onRetry={() => plan.refetch()} />;
  const p = plan.data;
  const today = isoDay(new Date());

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{p.title}</h2>
              <p className="text-sm text-slate-500">
                Exam on {formatDate(p.examDate)} · {p.progress.daysLeft} days left · {p.dailyHours}h/day
              </p>
            </div>
            <Badge tone={p.status === 'active' ? 'green' : 'slate'}>{p.status}</Badge>
          </div>
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-slate-600">
                {p.progress.completed}/{p.progress.totalSessions} sessions completed
              </span>
              <span className="font-medium">{p.progress.completionPercent}%</span>
            </div>
            <ProgressBar value={p.progress.completionPercent} />
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {p.subjects.map((s) => (
              <Badge key={s.name} tone={s.priority === 'high' ? 'red' : s.priority === 'low' ? 'slate' : 'indigo'}>
                {s.name}
              </Badge>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => rebalance.mutate()} loading={rebalance.isPending}>
              <RefreshCw className="size-4" /> Rebalance missed
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setAddOpen(true)}>
              <Plus className="size-4" /> Add session
            </Button>
            {p.status === 'active' ? (
              <Button size="sm" variant="ghost" onClick={() => setStatus.mutate('completed')}>Mark plan complete</Button>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setStatus.mutate('active')}>Reactivate</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => confirm('Delete this plan and all its sessions?') && deletePlan.mutate()}>
              <Trash2 className="size-4" /> Delete
            </Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="Why this plan" />
          <div className="max-h-64 overflow-y-auto p-5">
            {p.ai?.rationale ? <Markdown>{p.ai.rationale}</Markdown> : <p className="text-sm text-slate-500">Balanced across your subjects with weekly revision days and practice tests, and a final revision phase before the exam.</p>}
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <Button variant="ghost" size="sm" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Previous week">
            <ChevronLeft className="size-4" />
          </Button>
          <div className="text-sm font-semibold text-slate-800">
            {formatDate(`${from}T12:00:00`)} – {formatDate(`${to}T12:00:00`)}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Next week">
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <ErrorAlert error={sessions.error} className="m-4" />
        {sessions.isPending ? (
          <Loading />
        ) : (
          <div className="grid divide-y divide-slate-100 md:grid-cols-7 md:divide-x md:divide-y-0">
            {days.map((day) => {
              const list = byDay.get(day) ?? [];
              return (
                <div key={day} className={clsx('min-h-40 p-3', day === today && 'bg-indigo-50/50')}>
                  <p className={clsx('mb-2 text-xs font-semibold uppercase', day === today ? 'text-indigo-700' : 'text-slate-500')}>
                    {new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
                  </p>
                  <div className="space-y-2">
                    {list.length === 0 && <p className="text-xs text-slate-300">—</p>}
                    {list.map((s) => (
                      <div
                        key={s._id}
                        className={clsx(
                          'rounded-lg border p-2 text-xs',
                          s.status === 'completed' ? 'border-emerald-200 bg-emerald-50' : s.status === 'skipped' || s.status === 'rescheduled' ? 'border-slate-200 bg-slate-50 opacity-60' : 'border-slate-200 bg-white',
                        )}
                      >
                        <Badge tone={TYPE_TONE[s.type]}>{s.type.replace('_', ' ')}</Badge>
                        <p className={clsx('mt-1 font-medium text-slate-800', s.status === 'completed' && 'line-through')}>{s.title}</p>
                        <p className="text-slate-500">
                          {s.startTime ? `${s.startTime} · ` : ''}
                          {formatMinutes(s.durationMinutes)}
                        </p>
                        {s.status === 'planned' && (
                          <div className="mt-1.5 flex gap-1">
                            <button onClick={() => update.mutate({ sid: s._id, body: { status: 'completed', actualMinutes: s.durationMinutes } })} className="rounded p-1 text-emerald-600 hover:bg-emerald-50" aria-label="Mark complete" title="Complete">
                              <Check className="size-3.5" />
                            </button>
                            <button onClick={() => update.mutate({ sid: s._id, body: { status: 'skipped' } })} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Skip" title="Skip">
                              <SkipForward className="size-3.5" />
                            </button>
                            <button onClick={() => setReschedule(s)} className="rounded p-1 text-indigo-600 hover:bg-indigo-50" aria-label="Reschedule" title="Reschedule">
                              <CalendarDays className="size-3.5" />
                            </button>
                            <button onClick={() => remove.mutate(s._id)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Delete" title="Delete">
                              <X className="size-3.5" />
                            </button>
                          </div>
                        )}
                        {s.status === 'completed' && (
                          <button onClick={() => update.mutate({ sid: s._id, body: { status: 'planned' } })} className="mt-1 text-[11px] text-slate-500 underline">
                            Undo
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <RescheduleModal session={reschedule} onClose={() => setReschedule(null)} onDone={refresh} />
      <AddSessionModal planId={id} open={addOpen} onClose={() => setAddOpen(false)} onDone={refresh} />
    </div>
  );
}

function RescheduleModal({ session, onClose, onDone }: { session: Session | null; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const form = useFormError();
  useEffect(() => {
    if (session) {
      setDate(utcDay(session.date));
      setTime(session.startTime ?? '');
      form.clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);
  const save = useMutation({
    mutationFn: () => api.post(`/study-sessions/${session!._id}/reschedule`, { date, ...(time ? { startTime: time } : {}) }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: form.setError,
  });
  return (
    <Modal
      open={!!session}
      onClose={onClose}
      title="Reschedule session"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!date}>Move</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{session?.title}</p>
        <ErrorAlert error={form.banner(['date', 'startTime'])} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" htmlFor="rs-date" error={form.field('date')}>
            <Input id="rs-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Start time" htmlFor="rs-time" error={form.field('startTime')}>
            <Input id="rs-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function AddSessionModal({ planId, open, onClose, onDone }: { planId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(isoDay(new Date()));
  const [startTime, setStartTime] = useState('');
  const [durationMinutes, setDuration] = useState(60);
  const [type, setType] = useState('study');
  const form = useFormError();
  const save = useMutation({
    mutationFn: () => api.post(`/study-plans/${planId}/sessions`, { title, date, durationMinutes, type, ...(startTime ? { startTime } : {}) }),
    onSuccess: () => {
      onDone();
      onClose();
      setTitle('');
    },
    onError: form.setError,
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a session"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { form.clear(); save.mutate(); }} loading={save.isPending}>Add</Button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorAlert error={form.banner(['title', 'date', 'startTime', 'durationMinutes', 'type'])} />
        <Field label="Title" htmlFor="as-title" error={form.field('title')}>
          <Input id="as-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Organic chemistry revision" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" htmlFor="as-date" error={form.field('date')}>
            <Input id="as-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Start time" htmlFor="as-time" error={form.field('startTime')}>
            <Input id="as-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </Field>
          <Field label="Minutes" htmlFor="as-dur" error={form.field('durationMinutes')}>
            <Input id="as-dur" type="number" min={5} max={600} value={durationMinutes} onChange={(e) => setDuration(Number(e.target.value))} />
          </Field>
          <Field label="Type" htmlFor="as-type">
            <Select id="as-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="study">Study</option>
              <option value="revision">Revision</option>
              <option value="practice_test">Practice test</option>
              <option value="break">Break</option>
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function GenerateModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [examDate, setExamDate] = useState(isoDay(addDays(new Date(), 60)));
  const [dailyHours, setHours] = useState(3);
  const [preparationLevel, setLevel] = useState('intermediate');
  const [subjects, setSubjects] = useState<{ name: string; priority: string }[]>([{ name: '', priority: 'medium' }]);
  const [weakTopics, setWeak] = useState('');
  const [preferredStartTime, setStart] = useState('');
  const [preferredDays, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [useAi, setUseAi] = useState(true);
  const form = useFormError();

  const gen = useMutation({
    mutationFn: () =>
      api.post<{ plan: StudyPlan; sessionCount: number }>('/study-plans/generate', {
        ...(title.trim() ? { title: title.trim() } : {}),
        examDate,
        dailyHours,
        preparationLevel,
        subjects: subjects.filter((s) => s.name.trim()).map((s) => ({ name: s.name.trim(), priority: s.priority })),
        weakTopics: weakTopics.split(',').map((t) => t.trim()).filter(Boolean),
        ...(preferredStartTime ? { preferredStartTime } : {}),
        preferredDays,
        useAi,
      }),
    onSuccess: (r) => {
      toast(`Plan created with ${r.sessionCount} sessions`);
      qc.invalidateQueries({ queryKey: ['study-plans'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onCreated(r.plan._id);
    },
    onError: form.setError,
  });

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate a study plan"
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
        <ErrorAlert error={form.banner(['title', 'examDate', 'dailyHours', 'subjects', 'preferredStartTime'])} />
        <Field label="Title (optional)" htmlFor="gp-title" error={form.field('title')}>
          <Input id="gp-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. NEET 2027 plan" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Exam date" htmlFor="gp-date" error={form.field('examDate')}>
            <Input id="gp-date" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
          </Field>
          <Field label="Hours per day" htmlFor="gp-hours" error={form.field('dailyHours')}>
            <Input id="gp-hours" type="number" min={0.5} max={16} step={0.5} value={dailyHours} onChange={(e) => setHours(Number(e.target.value))} />
          </Field>
          <Field label="Current level" htmlFor="gp-level">
            <Select id="gp-level" value={preparationLevel} onChange={(e) => setLevel(e.target.value)}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </Select>
          </Field>
        </div>
        <Field label="Subjects" error={form.field('subjects')}>
          <div className="space-y-2">
            {subjects.map((s, i) => (
              <div key={i} className="flex gap-2">
                <Input value={s.name} onChange={(e) => setSubjects(subjects.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={`Subject ${i + 1}`} aria-label={`Subject ${i + 1}`} />
                <Select value={s.priority} onChange={(e) => setSubjects(subjects.map((x, j) => (j === i ? { ...x, priority: e.target.value } : x)))} className="w-32" aria-label="Priority">
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </Select>
                {subjects.length > 1 && (
                  <Button variant="ghost" onClick={() => setSubjects(subjects.filter((_, j) => j !== i))} aria-label="Remove subject">
                    <X className="size-4" />
                  </Button>
                )}
              </div>
            ))}
            {subjects.length < 20 && (
              <Button variant="secondary" size="sm" onClick={() => setSubjects([...subjects, { name: '', priority: 'medium' }])}>
                <Plus className="size-4" /> Add subject
              </Button>
            )}
          </div>
        </Field>
        <Field label="Weak topics (comma separated, optional)" htmlFor="gp-weak" hint="Topics you struggle with from quizzes are added automatically.">
          <Input id="gp-weak" value={weakTopics} onChange={(e) => setWeak(e.target.value)} placeholder="e.g. Integration, Electrochemistry" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Preferred start time" htmlFor="gp-start" error={form.field('preferredStartTime')}>
            <Input id="gp-start" type="time" value={preferredStartTime} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Study days">
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={preferredDays.includes(i)}
                  onClick={() => setDays(preferredDays.includes(i) ? preferredDays.filter((x) => x !== i) : [...preferredDays, i].sort())}
                  className={clsx('rounded-md px-2 py-1.5 text-xs font-medium', preferredDays.includes(i) ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600')}
                >
                  {d}
                </button>
              ))}
            </div>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="rounded border-slate-300 text-indigo-600" />
          Add an AI-written explanation of the plan
        </label>
      </div>
    </Modal>
  );
}
