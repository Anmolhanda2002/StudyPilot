'use client';

import type { Organization } from '@asp/shared';
import { useEffect, useState } from 'react';
import { RequirePermission } from '@/components/guard';
import { Badge, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, Select, StatusBadge, Toolbar, fmtDateTime } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useDebounced, useList, useOptions } from '@/lib/hooks';
import type { AuditRow } from '@/lib/types';

export default function AuditLogsPage() {
  return (
    <RequirePermission anyOf={['audit-logs:read']}>
      <AuditLogs />
    </RequirePermission>
  );
}

function AuditLogs() {
  const { isSuperAdmin } = useAuth();
  const list = useList<AuditRow>('audit-logs', '/audit-logs', {}, { limit: 50 });
  const { setFilter } = list;
  const orgs = useOptions<Organization>('organizations', '/organizations', {}, isSuperAdmin);
  const [action, setAction] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [actor, setActor] = useState('');
  const a = useDebounced(action);
  const r = useDebounced(resourceType);
  const ac = useDebounced(actor);
  useEffect(() => setFilter('action', /^[a-z0-9._-]*$/i.test(a) ? a : undefined), [a, setFilter]);
  useEffect(() => setFilter('resourceType', r), [r, setFilter]);
  useEffect(() => setFilter('actor', /^[a-f\d]{24}$/i.test(ac) ? ac : undefined), [ac, setFilter]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => setFilter('from', from ? new Date(`${from}T00:00:00`).toISOString() : undefined), [from, setFilter]);
  useEffect(() => setFilter('to', to ? new Date(`${to}T23:59:59`).toISOString() : undefined), [to, setFilter]);
  const [detail, setDetail] = useState<AuditRow | null>(null);

  return (
    <>
      <PageHeader title="Audit logs" description="Security-relevant actions: sign-ins, permission changes, content and plan changes." />
      <Card padded={false}>
        <Toolbar>
          <Field label="Action">
            <Input className="w-44" placeholder="e.g. auth.login" value={action} onChange={(e) => setAction(e.target.value)} />
          </Field>
          <Field label="Resource">
            <Input className="w-36" placeholder="e.g. User" value={resourceType} onChange={(e) => setResourceType(e.target.value)} />
          </Field>
          <Field label="Actor id">
            <Input className="w-56 font-mono text-xs" placeholder="24-char user id" value={actor} onChange={(e) => setActor(e.target.value)} />
          </Field>
          <Field label="Result">
            <Select className="w-32" value={String(list.filters.status ?? '')} onChange={(e) => list.setFilter('status', e.target.value)}>
              <option value="">Any</option>
              <option value="success">Success</option>
              <option value="failure">Failure</option>
            </Select>
          </Field>
          <Field label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          {isSuperAdmin && (
            <Field label="Organization">
              <Select className="w-44" value={String(list.filters.organization ?? '')} onChange={(e) => list.setFilter('organization', e.target.value)}>
                <option value="">All</option>
                {orgs.data?.map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(l) => l._id}
          onRowClick={setDetail}
          columns={[
            { key: 'when', header: 'Time', cell: (l) => <span className="whitespace-nowrap text-xs">{fmtDateTime(l.createdAt)}</span> },
            { key: 'action', header: 'Action', cell: (l) => <code className="text-xs text-slate-800">{l.action}</code> },
            {
              key: 'actor',
              header: 'Actor',
              cell: (l) => (
                <div className="text-xs">
                  <div>{l.actorEmail ?? <span className="text-slate-400">system / anonymous</span>}</div>
                  {l.actorRole && <div className="text-slate-400">{l.actorRole}</div>}
                </div>
              ),
            },
            { key: 'res', header: 'Resource', cell: (l) => (l.resourceType ? <span className="text-xs">{l.resourceType} <span className="font-mono text-slate-400">{l.resourceId?.slice(-8)}</span></span> : '—') },
            { key: 'status', header: 'Result', cell: (l) => <StatusBadge status={l.status} /> },
            { key: 'ip', header: 'IP', cell: (l) => <span className="font-mono text-xs">{l.ip ?? '—'}</span> },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {detail && (
        <Modal open onClose={() => setDetail(null)} title="Audit entry" size="lg">
          <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">Action</dt>
            <dd>
              <code>{detail.action}</code> <StatusBadge status={detail.status} />
            </dd>
            <dt className="text-slate-500">Time</dt>
            <dd>{fmtDateTime(detail.createdAt)}</dd>
            <dt className="text-slate-500">Actor</dt>
            <dd>
              {detail.actorEmail ?? '—'} {detail.actorRole && <Badge>{detail.actorRole}</Badge>} <span className="font-mono text-xs text-slate-400">{detail.actor}</span>
            </dd>
            <dt className="text-slate-500">Resource</dt>
            <dd>
              {detail.resourceType ?? '—'} <span className="font-mono text-xs">{detail.resourceId}</span>
            </dd>
            <dt className="text-slate-500">IP / request</dt>
            <dd className="font-mono text-xs">
              {detail.ip ?? '—'} · {detail.requestId ?? '—'}
            </dd>
            <dt className="text-slate-500">User agent</dt>
            <dd className="break-all text-xs">{detail.userAgent ?? '—'}</dd>
            <dt className="text-slate-500">Metadata</dt>
            <dd>
              <pre className="max-h-72 overflow-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(detail.metadata ?? {}, null, 2)}</pre>
            </dd>
          </dl>
        </Modal>
      )}
    </>
  );
}
