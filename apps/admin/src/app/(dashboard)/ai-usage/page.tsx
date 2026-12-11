'use client';

import { BarsChart, TrendChart } from '@/components/charts';
import { RequirePermission } from '@/components/guard';
import { RangePicker, useRange } from '@/components/range';
import { Card, DataTable, ErrorState, PageHeader, Spinner, Stat, fmtNum, fmtPct, fmtUsd } from '@/components/ui';
import { useGet } from '@/lib/hooks';
import type { AiUsageReport } from '@/lib/types';

export default function AiUsagePage() {
  return (
    <RequirePermission anyOf={['ai-usage:read']}>
      <AiUsage />
    </RequirePermission>
  );
}

function AiUsage() {
  const range = useRange(30);
  const q = useGet<AiUsageReport>(['ai-usage'], '/analytics/ai-usage', range.query);
  const d = q.data;
  const totals = d?.daily.reduce((a, x) => ({ requests: a.requests + x.requests, tokens: a.tokens + x.tokens, cost: a.cost + x.estimatedCostUsd, errors: a.errors + x.errors }), { requests: 0, tokens: 0, cost: 0, errors: 0 });

  return (
    <>
      <PageHeader title="AI usage" description="Requests, tokens and estimated cost by feature and provider. Prompts are never stored." actions={<RangePicker range={range} />} />
      {q.isLoading ? (
        <Spinner />
      ) : q.error || !d || !totals ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Requests" value={fmtNum(totals.requests)} />
            <Stat label="Tokens" value={fmtNum(totals.tokens)} />
            <Stat label="Estimated cost" value={fmtUsd(totals.cost)} />
            <Stat label="Error rate" value={fmtPct(totals.requests ? Math.round((totals.errors / totals.requests) * 100) : 0)} sub={`${fmtNum(totals.errors)} failed calls`} />
          </div>
          <Card title="Daily requests">
            <TrendChart data={d.daily} x="date" series={[{ key: 'requests', label: 'Requests' }, { key: 'errors', label: 'Errors', color: '#ef4444' }]} />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="By feature">
              <BarsChart data={d.byFeature} x="feature" layout="vertical" series={[{ key: 'requests', label: 'Requests' }]} />
            </Card>
            <Card title="Top users" padded={false}>
              <DataTable
                rows={d.topUsers}
                rowKey={(u) => String(u.user)}
                columns={[
                  { key: 'name', header: 'User', cell: (u) => u.name },
                  { key: 'req', header: 'Requests', cell: (u) => fmtNum(u.requests), className: 'text-right' },
                  { key: 'tok', header: 'Tokens', cell: (u) => fmtNum(u.tokens), className: 'text-right' },
                ]}
              />
            </Card>
          </div>
          <Card title="Providers & models" padded={false}>
            <DataTable
              rows={d.byProvider}
              rowKey={(p) => `${p.provider}:${p.model}`}
              columns={[
                { key: 'p', header: 'Provider', cell: (p) => <span className="font-medium capitalize">{p.provider}</span> },
                { key: 'm', header: 'Model', cell: (p) => <code className="text-xs">{p.model}</code> },
                { key: 'r', header: 'Requests', cell: (p) => fmtNum(p.requests), className: 'text-right' },
                { key: 'e', header: 'Error rate', cell: (p) => <span className={p.errorRate > 10 ? 'text-red-600' : ''}>{fmtPct(p.errorRate)}</span>, className: 'text-right' },
                { key: 'f', header: 'Fallbacks', cell: (p) => fmtNum(p.fallbacks), className: 'text-right' },
                { key: 'l', header: 'Avg latency', cell: (p) => `${fmtNum(p.avgLatencyMs)} ms`, className: 'text-right' },
                { key: 'c', header: 'Cost', cell: (p) => fmtUsd(p.estimatedCostUsd), className: 'text-right' },
              ]}
            />
          </Card>
          <Card title="Feature costs" padded={false}>
            <DataTable
              rows={d.byFeature}
              rowKey={(f) => f.feature}
              columns={[
                { key: 'f', header: 'Feature', cell: (f) => f.feature },
                { key: 'r', header: 'Requests', cell: (f) => fmtNum(f.requests), className: 'text-right' },
                { key: 't', header: 'Tokens', cell: (f) => fmtNum(f.tokens), className: 'text-right' },
                { key: 'c', header: 'Cost', cell: (f) => fmtUsd(f.estimatedCostUsd), className: 'text-right' },
              ]}
            />
          </Card>
        </div>
      )}
    </>
  );
}
