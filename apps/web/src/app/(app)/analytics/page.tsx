'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, CardHeader, ErrorAlert, PageHeader, ProgressBar, Select, Skeleton, Stat } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, formatMinutes } from '@/lib/format';
import type { MyAnalytics } from '@/lib/types';

export default function AnalyticsPage() {
  const [days, setDays] = useState(90);
  const q = useQuery({ queryKey: ['analytics', 'me', days], queryFn: () => api.get<MyAnalytics>('/analytics/me', { days }) });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="How your accuracy, study time and topic mastery are trending."
        actions={
          <Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-40" aria-label="Time range">
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={180}>Last 6 months</option>
            <option value={365}>Last year</option>
          </Select>
        }
      />
      <ErrorAlert error={q.error} onRetry={() => q.refetch()} />
      {q.isPending ? (
        <div className="grid gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : q.data ? (
        <Body d={q.data} />
      ) : null}
    </div>
  );
}

function Body({ d }: { d: MyAnalytics }) {
  const s = d.summary;
  const topTopics = [...d.topics].sort((a, b) => b.attempted - a.attempted).slice(0, 12);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Overall accuracy" value={s.overallAccuracy === null ? '—' : `${s.overallAccuracy}%`} hint={`${s.questionsAnswered} questions answered`} />
        <Stat label="Study time" value={formatMinutes(s.totalStudyMinutes)} hint={`Streak ${s.currentStreak} · best ${s.longestStreak}`} />
        <Stat label="Mock exams" value={s.examsTaken} />
        <Stat label="Flashcard reviews" value={s.flashcardReviews} hint={`${s.tutorQuestions} tutor questions`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Accuracy by week" />
          <div className="h-72 p-4">
            {d.accuracyTrend.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={d.accuracyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="week" fontSize={11} />
                  <YAxis domain={[0, 100]} fontSize={11} width={32} unit="%" />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="quizAccuracy" name="Quizzes" stroke="#6366f1" strokeWidth={2} connectNulls dot={false} />
                  <Line type="monotone" dataKey="examAccuracy" name="Mock exams" stroke="#f59e0b" strokeWidth={2} connectNulls dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">Take quizzes or exams to see your accuracy trend.</p>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Completed study sessions" />
          <div className="h-72 p-4">
            {d.studyTime.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={d.studyTime}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(5)} fontSize={11} />
                  <YAxis fontSize={11} width={32} />
                  <Tooltip />
                  <Area type="monotone" dataKey="minutes" name="Minutes" stroke="#10b981" fill="#d1fae5" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">Complete planner sessions to track your study time.</p>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Topic mastery" subtitle="Mastery weights recent answers more heavily" />
          <div className="h-80 p-4">
            {topTopics.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topTopics} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" domain={[0, 100]} fontSize={11} unit="%" />
                  <YAxis type="category" dataKey="topic" width={120} fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="mastery" name="Mastery" fill="#6366f1" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="accuracy" name="Accuracy" fill="#c7d2fe" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">No topic data yet.</p>
            )}
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Strengths & weaknesses" />
            <div className="space-y-3 p-5 text-sm">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Strong</p>
                <div className="flex flex-wrap gap-1.5">{d.strengths.length ? d.strengths.map((t) => <Badge key={t} tone="green">{t}</Badge>) : <span className="text-slate-400">—</span>}</div>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Needs work</p>
                <div className="flex flex-wrap gap-1.5">{d.weaknesses.length ? d.weaknesses.map((t) => <Badge key={t} tone="red">{t}</Badge>) : <span className="text-slate-400">—</span>}</div>
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Recommendations" />
            <ul className="divide-y divide-slate-100">
              {d.recommendations.length === 0 && <li className="p-5 text-sm text-slate-500">You’re on track. Keep it up!</li>}
              {d.recommendations.map((r, i) => {
                const href = r.action?.route === '/quizzes/new' && r.type === 'practice' ? `/quizzes/new?topic=${encodeURIComponent(r.title.replace(/^Practise /, ''))}` : r.action?.route;
                return (
                  <li key={i} className="p-4">
                    <p className="text-sm font-medium text-slate-900">{r.title}</p>
                    <p className="text-xs text-slate-500">{r.detail}</p>
                    {href && (
                      <Link href={href} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
                        Go <ArrowRight className="size-3" />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent mock exams" />
          <ul className="divide-y divide-slate-100">
            {d.recentExams.length === 0 && <li className="p-5 text-sm text-slate-500">No exams yet.</li>}
            {d.recentExams.map((e) => (
              <li key={e._id}>
                <Link href={`/exams/attempts/${e._id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50">
                  <span>
                    {e.mockExam?.title ?? 'Exam'} <span className="text-slate-400">· {formatDate(e.submittedAt)}</span>
                  </span>
                  <span className="font-medium">
                    {e.result?.score ?? '—'}/{e.result?.maxScore ?? e.mockExam?.totalMarks ?? '—'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Course progress" />
          <div className="space-y-4 p-5">
            {d.courses.length === 0 && <p className="text-sm text-slate-500">Start a course to track progress.</p>}
            {d.courses.map((c) =>
              c.course ? (
                <div key={c._id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <Link href={`/courses/${c.course._id}`} className="font-medium text-slate-800 hover:text-indigo-700">{c.course.title}</Link>
                    <span className="text-slate-500">{c.progressPercent}%</span>
                  </div>
                  <ProgressBar value={c.progressPercent} />
                </div>
              ) : null,
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
