'use client';

import { useQuery } from '@tanstack/react-query';
import { Clock, Flame, Layers, Target } from 'lucide-react';
import Link from 'next/link';
import { Badge, Card, CardHeader, EmptyState, ErrorAlert, LinkButton, PageHeader, ProgressBar, Skeleton, Stat } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, formatMinutes, timeAgo } from '@/lib/format';
import type { DashboardData } from '@/lib/types';

const SESSION_TONE = { study: 'indigo', revision: 'blue', practice_test: 'amber', break: 'slate' } as const;

export default function DashboardPage() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<DashboardData>('/dashboard') });

  if (q.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (q.isError) return <ErrorAlert error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const s = d.stats;
  const goalPct = s.dailyGoalMinutes ? (s.todayCompletedMinutes / s.dailyGoalMinutes) * 100 : 0;

  return (
    <div className="space-y-6">
      <PageHeader title={`Hi, ${d.user.name.split(' ')[0] || 'there'} 👋`} description="Here’s where your preparation stands today." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Streak" value={`${s.currentStreak} day${s.currentStreak === 1 ? '' : 's'}`} hint={`Longest: ${s.longestStreak} days`} icon={<Flame className="size-4 text-orange-500" />} />
        <Card className="p-4">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Today</span>
            <Clock className="size-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-semibold">
            {formatMinutes(s.todayCompletedMinutes)}
            <span className="text-sm font-normal text-slate-500"> / {formatMinutes(s.dailyGoalMinutes)}</span>
          </div>
          <ProgressBar value={goalPct} className="mt-2" tone={goalPct >= 100 ? 'green' : 'indigo'} />
          <div className="mt-1 text-xs text-slate-500">{formatMinutes(s.todayPlannedMinutes)} planned</div>
        </Card>
        <Stat label="Accuracy" value={s.averageAccuracy === null ? '—' : `${s.averageAccuracy}%`} hint="Recent quizzes and exams" icon={<Target className="size-4 text-emerald-500" />} />
        <Stat
          label="Flashcards due"
          value={s.dueFlashcards}
          hint={
            s.dueFlashcards ? (
              <Link href="/flashcards/review" className="font-medium text-indigo-600 hover:underline">
                Review now →
              </Link>
            ) : (
              'All caught up'
            )
          }
          icon={<Layers className="size-4 text-sky-500" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Today’s plan" action={<Link href="/planner" className="text-xs font-medium text-indigo-600 hover:underline">Open planner</Link>} />
          <div className="divide-y divide-slate-100">
            {d.todaySessions.length === 0 ? (
              <div className="p-5">
                <EmptyState title="Nothing scheduled today" description="Generate a study plan to get a daily schedule." action={<LinkButton href="/planner">Create a plan</LinkButton>} />
              </div>
            ) : (
              d.todaySessions.map((sess) => (
                <div key={sess._id} className="flex items-center gap-3 px-5 py-3">
                  <Badge tone={SESSION_TONE[sess.type]}>{sess.type.replace('_', ' ')}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{sess.title}</p>
                    <p className="text-xs text-slate-500">
                      {sess.startTime ? `${sess.startTime} · ` : ''}
                      {formatMinutes(sess.durationMinutes)}
                    </p>
                  </div>
                  <Badge tone={sess.status === 'completed' ? 'green' : sess.status === 'skipped' ? 'red' : 'slate'}>{sess.status}</Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Weak topics" subtitle="Lowest mastery from your answers" />
          <div className="space-y-3 p-5">
            {d.weakTopics.length === 0 ? (
              <p className="text-sm text-slate-500">Answer a few quizzes to see which topics need work.</p>
            ) : (
              d.weakTopics.map((t) => (
                <div key={t.topic}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium text-slate-800">{t.topic}</span>
                    <span className="text-slate-500">{t.mastery}%</span>
                  </div>
                  <ProgressBar value={t.mastery} tone={t.mastery < 40 ? 'amber' : 'indigo'} />
                </div>
              ))
            )}
            {d.weakTopics.length > 0 && (
              <LinkButton href={`/quizzes/new?topic=${encodeURIComponent(d.weakTopics[0]!.topic)}`} variant="secondary" className="w-full">
                Practise {d.weakTopics[0]!.topic}
              </LinkButton>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Continue learning" action={<Link href="/courses" className="text-xs font-medium text-indigo-600 hover:underline">All courses</Link>} />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            {d.continueLearning.length === 0 && d.recommendedCourses.length === 0 && (
              <p className="text-sm text-slate-500 sm:col-span-2">No courses yet. Browse the catalog to get started.</p>
            )}
            {d.continueLearning.map((p) =>
              p.course ? (
                <Link key={p._id} href={`/courses/${p.course._id}`} className="rounded-lg border border-slate-200 p-4 transition hover:border-indigo-300 hover:shadow-sm">
                  <p className="font-medium text-slate-900">{p.course.title}</p>
                  {p.lastChapter && <p className="mt-0.5 text-xs text-slate-500">Last: {p.lastChapter.title}</p>}
                  <ProgressBar value={p.progressPercent} className="mt-3" />
                  <p className="mt-1 text-xs text-slate-500">{p.progressPercent}% complete</p>
                </Link>
              ) : null,
            )}
            {d.continueLearning.length === 0 &&
              d.recommendedCourses.slice(0, 4).map((c) => (
                <Link key={c._id} href={`/courses/${c._id}`} className="rounded-lg border border-slate-200 p-4 transition hover:border-indigo-300 hover:shadow-sm">
                  <Badge tone="indigo">Recommended</Badge>
                  <p className="mt-2 font-medium text-slate-900">{c.title}</p>
                  {c.level && <p className="text-xs capitalize text-slate-500">{c.level}</p>}
                </Link>
              ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Upcoming exams" />
          <div className="space-y-3 p-5">
            {d.upcomingExams.length === 0 ? (
              <p className="text-sm text-slate-500">Add exam goals in settings to see countdowns here.</p>
            ) : (
              d.upcomingExams.map((e) => (
                <div key={`${e.examination}-${e.date}`} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{e.name}</p>
                    <p className="text-xs text-slate-500">
                      {e.label ? `${e.label} · ` : ''}
                      {formatDate(e.date)}
                    </p>
                  </div>
                  <Badge tone={e.daysLeft <= 14 ? 'red' : 'indigo'}>{e.daysLeft}d</Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Recent activity" />
        <div className="grid divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
          <ActivityColumn
            title="Quizzes"
            empty="No quizzes taken yet"
            items={d.recentActivity.quizzes.map((a) => ({
              id: a._id,
              href: `/quizzes/attempts/${a._id}`,
              title: a.quiz?.title ?? 'Quiz',
              meta: `${a.result?.accuracy ?? 0}% · ${timeAgo(a.submittedAt)}`,
            }))}
          />
          <ActivityColumn
            title="Mock exams"
            empty="No exams taken yet"
            items={d.recentActivity.exams.map((a) => ({
              id: a._id,
              href: `/exams/attempts/${a._id}`,
              title: a.mockExam?.title ?? 'Exam',
              meta: `${a.result?.score ?? '—'}/${a.result?.maxScore ?? '—'} · ${timeAgo(a.submittedAt)}`,
            }))}
          />
          <ActivityColumn
            title="Documents"
            empty="No documents uploaded yet"
            items={d.recentActivity.documents.map((doc) => ({ id: doc._id, href: `/documents/${doc._id}`, title: doc.title, meta: `${doc.status} · ${timeAgo(doc.createdAt)}` }))}
          />
        </div>
      </Card>
    </div>
  );
}

function ActivityColumn({ title, items, empty }: { title: string; empty: string; items: { id: string; href: string; title: string; meta: string }[] }) {
  return (
    <div className="p-5">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-slate-400">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.id}>
              <Link href={i.href} className="block rounded-md p-1 -m-1 hover:bg-slate-50">
                <p className="truncate text-sm font-medium text-slate-800">{i.title}</p>
                <p className="text-xs text-slate-500">{i.meta}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
