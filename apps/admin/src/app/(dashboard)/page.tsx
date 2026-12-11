'use client';

import Link from 'next/link';
import { BarsChart, DonutChart, TrendChart } from '@/components/charts';
import { RangePicker, useRange } from '@/components/range';
import { Card, DataTable, ErrorState, PageHeader, Spinner, Stat, fmtNum, fmtPct, fmtUsd } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useGet } from '@/lib/hooks';
import type { OrgAnalytics, PlatformAnalytics } from '@/lib/types';

export default function OverviewPage() {
  const { user, can } = useAuth();
  const range = useRange(30);
  const showOrg = can('analytics:org');
  const showPlatform = can('analytics:platform');

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome back, ${user?.name.split(' ')[0] ?? ''}`} description="Learning activity and platform health at a glance." actions={<RangePicker range={range} />} />
      {showOrg && <OrgOverview query={range.query} />}
      {showPlatform && <PlatformOverview query={range.query} />}
      {!showOrg && !showPlatform && (
        <Card>
          <p className="text-sm text-slate-600">Use the sidebar to manage content. Analytics require the analytics permission.</p>
        </Card>
      )}
    </div>
  );
}

function OrgOverview({ query }: { query: { from: string; to: string } }) {
  const q = useGet<OrgAnalytics>(['analytics-org'], '/analytics/organization', query);
  if (q.isLoading) return <Spinner />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Students" value={fmtNum(d.students.total)} sub={`+${d.students.newInRange} in range`} />
        <Stat label="Active (7d)" value={fmtNum(d.students.activeLast7Days)} sub={d.students.total ? `${Math.round((d.students.activeLast7Days / d.students.total) * 100)}% of students` : undefined} />
        <Stat label="Quiz attempts" value={fmtNum(d.quizzes.attempts)} sub={`Avg accuracy ${fmtPct(d.quizzes.averageAccuracy)}`} />
        <Stat label="Documents" value={fmtNum(d.documentsUploaded)} sub="uploaded in range" />
        <Stat label="AI requests" value={fmtNum(d.ai.requests)} sub={`${fmtNum(d.ai.tokens)} tokens`} />
        <Stat label="AI cost" value={fmtUsd(d.ai.estimatedCostUsd)} sub="estimated" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="New sign-ups">
          <TrendChart data={d.signups} x="date" series={[{ key: 'count', label: 'Sign-ups' }]} />
        </Card>
        <Card title="Weakest topics" actions={<Link href="/students" className="text-xs text-brand-600 hover:underline">Students →</Link>}>
          <BarsChart data={d.weakTopics.slice(0, 8)} x="topic" series={[{ key: 'accuracy', label: 'Accuracy %', color: '#ef4444' }]} layout="vertical" />
        </Card>
      </div>
      <Card title="Mock exam performance" padded={false}>
        <DataTable
          rows={d.mockExams}
          rowKey={(r) => String(r.mockExam)}
          columns={[
            { key: 'title', header: 'Exam', cell: (r) => <Link className="font-medium text-brand-700 hover:underline" href={`/mock-exams/${r.mockExam}`}>{r.title}</Link> },
            { key: 'attempts', header: 'Attempts', cell: (r) => fmtNum(r.attempts), className: 'text-right' },
            { key: 'score', header: 'Avg score', cell: (r) => r.averageScore, className: 'text-right' },
            { key: 'acc', header: 'Avg accuracy', cell: (r) => fmtPct(r.averageAccuracy), className: 'text-right' },
          ]}
        />
      </Card>
    </div>
  );
}

function PlatformOverview({ query }: { query: { from: string; to: string } }) {
  const q = useGet<PlatformAnalytics>(['analytics-platform'], '/analytics/platform', query);
  if (q.isLoading) return <Spinner />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const toRows = (m: Record<string, number>) => Object.entries(m).map(([name, value]) => ({ name: name.replace('_', ' '), value }));
  const providers = Object.values(
    d.aiProviders.reduce<Record<string, { provider: string; success: number; error: number }>>((acc, p) => {
      const row = (acc[p.provider] ??= { provider: p.provider, success: 0, error: 0 });
      if (p.status === 'success') row.success += p.requests;
      else row.error += p.requests;
      return acc;
    }, {}),
  );
  return (
    <div className="space-y-4">
      <h2 className="pt-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Platform</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Organizations" value={fmtNum(Object.values(d.organizations).reduce((a, b) => a + b, 0))} sub={`${d.organizations.suspended ?? 0} suspended`} />
        <Stat label="Users" value={fmtNum(Object.values(d.usersByRole).reduce((a, b) => a + b, 0))} />
        <Stat label="Paid subscriptions" value={fmtNum((d.activeSubscriptions.pro ?? 0) + (d.activeSubscriptions.institution ?? 0))} />
        <Stat label="Storage" value={`${fmtNum(d.documents.reduce((a, b) => a + b.storageMb, 0))} MB`} sub={`${fmtNum(d.documents.reduce((a, b) => a + b.count, 0))} documents`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Users by role">
          <DonutChart data={toRows(d.usersByRole)} />
        </Card>
        <Card title="Active subscriptions">
          <DonutChart data={toRows(d.activeSubscriptions)} />
        </Card>
        <Card title="AI provider requests">
          <BarsChart data={providers} x="provider" series={[{ key: 'success', label: 'Success', color: '#10b981' }, { key: 'error', label: 'Errors', color: '#ef4444' }]} />
        </Card>
      </div>
      <Card title="Platform sign-ups">
        <TrendChart data={d.signups} x="date" series={[{ key: 'count', label: 'Sign-ups' }]} />
      </Card>
    </div>
  );
}
