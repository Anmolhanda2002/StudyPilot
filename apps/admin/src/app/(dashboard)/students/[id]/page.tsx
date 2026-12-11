'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { BarsChart, TrendChart } from '@/components/charts';
import { RequirePermission } from '@/components/guard';
import { Badge, Card, DataTable, ErrorState, PageHeader, Spinner, Stat, fmtDate, fmtDateTime, fmtNum, fmtPct } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import type { StudentAnalytics } from '@/lib/types';

export default function StudentPage() {
  return (
    <RequirePermission anyOf={['students:read']}>
      <StudentView />
    </RequirePermission>
  );
}

function StudentView() {
  const { id } = useParams<{ id: string }>();
  const q = useGet<StudentAnalytics>(['student', id], `/analytics/students/${id}`);
  if (q.isLoading) return <Spinner />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const s = d.summary;

  return (
    <>
      <Link href="/students" className="mb-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" /> Students
      </Link>
      <PageHeader title={d.student.name} description={`${d.student.email} · joined ${fmtDate(d.student.joinedAt)} · last sign-in ${fmtDateTime(d.student.lastLoginAt)}`} />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Streak" value={`${s.currentStreak} days`} sub={`best ${s.longestStreak}`} />
          <Stat label="Study time" value={`${Math.round(s.totalStudyMinutes / 60)} h`} />
          <Stat label="Accuracy" value={fmtPct(s.overallAccuracy)} sub={`${fmtNum(s.questionsAnswered)} questions`} />
          <Stat label="Mock exams" value={s.examsTaken} sub={`${s.tutorQuestions} tutor questions · ${s.flashcardReviews} card reviews`} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Weekly accuracy">
            <TrendChart data={d.accuracyTrend} x="week" area={false} series={[{ key: 'quizAccuracy', label: 'Quizzes %' }, { key: 'examAccuracy', label: 'Mock exams %' }]} />
          </Card>
          <Card title="Daily study minutes">
            <BarsChart data={d.studyTime} x="date" series={[{ key: 'minutes', label: 'Minutes' }]} />
          </Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Strengths">
            {d.strengths.length ? (
              <div className="flex flex-wrap gap-1">
                {d.strengths.map((t) => (
                  <Badge key={t} tone="green">
                    {t}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">Not enough practice yet.</p>
            )}
          </Card>
          <Card title="Needs work">
            {d.weaknesses.length ? (
              <div className="flex flex-wrap gap-1">
                {d.weaknesses.map((t) => (
                  <Badge key={t} tone="red">
                    {t}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No weak topics identified.</p>
            )}
          </Card>
          <Card title="Recommendations">
            <ul className="space-y-2 text-sm">
              {d.recommendations.map((r, i) => (
                <li key={i}>
                  <div className="font-medium text-slate-800">{r.title}</div>
                  <div className="text-xs text-slate-500">{r.detail}</div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <Card title="Topic mastery" padded={false}>
          <DataTable
            rows={d.topics}
            rowKey={(t) => t.topic}
            columns={[
              { key: 'topic', header: 'Topic', cell: (t) => t.topic },
              { key: 'att', header: 'Attempted', cell: (t) => t.attempted, className: 'text-right' },
              { key: 'acc', header: 'Accuracy', cell: (t) => fmtPct(t.accuracy), className: 'text-right' },
              {
                key: 'mastery',
                header: 'Mastery',
                cell: (t) => (
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full ${t.mastery < 50 ? 'bg-red-500' : t.mastery < 75 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${t.mastery}%` }} />
                    </div>
                    <span className="text-xs text-slate-500">{t.mastery}%</span>
                  </div>
                ),
              },
              { key: 'last', header: 'Last practised', cell: (t) => fmtDate(t.lastAttemptAt) },
            ]}
          />
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Recent mock exams" padded={false}>
            <DataTable
              rows={d.recentExams}
              rowKey={(e) => e._id}
              columns={[
                { key: 'title', header: 'Exam', cell: (e) => e.mockExam?.title ?? 'Deleted exam' },
                { key: 'score', header: 'Score', cell: (e) => `${e.result?.score ?? '—'} / ${e.result?.maxScore ?? e.mockExam?.totalMarks ?? '—'}`, className: 'text-right' },
                { key: 'acc', header: 'Accuracy', cell: (e) => fmtPct(e.result?.accuracy), className: 'text-right' },
                { key: 'when', header: 'Submitted', cell: (e) => fmtDate(e.submittedAt) },
              ]}
            />
          </Card>
          <Card title="Courses" padded={false}>
            <DataTable
              rows={d.courses}
              rowKey={(c) => c._id}
              columns={[
                { key: 'title', header: 'Course', cell: (c) => c.course?.title ?? 'Deleted course' },
                { key: 'p', header: 'Progress', cell: (c) => fmtPct(Math.round(c.progressPercent)), className: 'text-right' },
                { key: 'm', header: 'Minutes', cell: (c) => fmtNum(c.studyMinutes), className: 'text-right' },
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  );
}
