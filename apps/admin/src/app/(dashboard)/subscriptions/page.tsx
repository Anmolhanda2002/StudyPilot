'use client';

import { formatMinor, type ApiSuccessBody, type PaginationMeta } from '@asp/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { RequirePermission } from '@/components/guard';
import { Alert, Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Pagination, Select, Stat, StatusBadge, Toolbar, fmtDate, fmtDateTime, useToast } from '@/components/ui';
import { ApiError, api, errorMessage, fieldErrors } from '@/lib/api';
import { useApiMutation, useDebounced, useList } from '@/lib/hooks';
import type { AdminUser, PaymentRow, SubscriptionRow } from '@/lib/types';

export default function SubscriptionsPage() {
  return (
    <RequirePermission anyOf={['subscriptions:manage']}>
      <Subscriptions />
    </RequirePermission>
  );
}

const who = (u: SubscriptionRow['user']) =>
  u && typeof u === 'object' ? (
    <div>
      <div className="font-medium text-slate-900">{u.name}</div>
      <div className="text-xs text-slate-500">{u.email}</div>
    </div>
  ) : (
    <span className="text-slate-400">Deleted user</span>
  );

const planTone = { free: 'gray', pro: 'indigo', institution: 'blue' } as const;

function Subscriptions() {
  const [tab, setTab] = useState<'subscriptions' | 'payments'>('subscriptions');
  const [assigning, setAssigning] = useState(false);
  return (
    <>
      <PageHeader
        title="Subscriptions & payments"
        description="Plans, renewals and revenue across the platform."
        actions={
          <Button onClick={() => setAssigning(true)}>
            <UserPlus className="h-4 w-4" /> Assign plan
          </Button>
        }
      />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {(['subscriptions', 'payments'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={clsx('-mb-px border-b-2 px-3 py-2 text-sm font-medium capitalize', tab === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'subscriptions' ? <SubscriptionTable /> : <Payments />}
      {assigning && <AssignPlan onClose={() => setAssigning(false)} />}
    </>
  );
}

function SubscriptionTable() {
  const list = useList<SubscriptionRow>('subscriptions', '/subscriptions');
  return (
    <Card padded={false}>
      <Toolbar>
        <Select className="w-36" value={String(list.filters.plan ?? '')} onChange={(e) => list.setFilter('plan', e.target.value)}>
          <option value="">All plans</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
          <option value="institution">Institution</option>
        </Select>
        <Select className="w-36" value={String(list.filters.status ?? '')} onChange={(e) => list.setFilter('status', e.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="trialing">Trialing</option>
          <option value="past_due">Past due</option>
          <option value="cancelled">Cancelled</option>
          <option value="expired">Expired</option>
        </Select>
      </Toolbar>
      <DataTable
        rows={list.items}
        loading={list.isFetching}
        error={list.error}
        rowKey={(s) => s._id}
        columns={[
          { key: 'user', header: 'User', cell: (s) => who(s.user) },
          { key: 'plan', header: 'Plan', cell: (s) => <Badge tone={planTone[s.plan]}>{s.plan}</Badge> },
          {
            key: 'status',
            header: 'Status',
            cell: (s) => (
              <span className="inline-flex items-center gap-1">
                <StatusBadge status={s.status} />
                {s.cancelAtPeriodEnd && <Badge tone="amber">ends at period end</Badge>}
              </span>
            ),
          },
          { key: 'provider', header: 'Provider', cell: (s) => s.provider },
          { key: 'start', header: 'Started', cell: (s) => fmtDate(s.currentPeriodStart ?? s.createdAt) },
          { key: 'end', header: 'Renews / ends', cell: (s) => (s.currentPeriodEnd ? fmtDate(s.currentPeriodEnd) : 'No end') },
        ]}
      />
      <Pagination meta={list.meta} onPage={list.setPage} />
    </Card>
  );
}

function Payments() {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['payments', page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.raw('GET', '/subscriptions/payments', { query: { page, limit: 20 } });
      const body = (await res.json()) as ApiSuccessBody<PaymentRow[]> & { message: string; error?: { code: string } };
      if (!res.ok) throw new ApiError(res.status, body.error?.code ?? 'HTTP_ERROR', body.message);
      return { items: body.data, pagination: body.meta?.pagination as PaginationMeta, revenue: (body.meta?.revenue ?? []) as { _id: string; total: number }[] };
    },
  });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(q.data?.revenue.length ? q.data.revenue : [{ _id: 'INR', total: 0 }]).map((r) => (
          <Stat key={r._id} label={`Revenue (${r._id})`} value={formatMinor(r.total, r._id)} sub="all succeeded payments" />
        ))}
        <Stat label="Payments" value={q.data?.pagination?.total ?? '—'} />
      </div>
      <Card padded={false}>
        <DataTable
          rows={q.data?.items}
          loading={q.isFetching}
          error={q.error}
          rowKey={(p) => p._id}
          columns={[
            { key: 'user', header: 'User', cell: (p) => who(p.user) },
            { key: 'amount', header: 'Amount', cell: (p) => formatMinor(p.amountMinor, p.currency), className: 'text-right' },
            { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
            { key: 'provider', header: 'Provider', cell: (p) => `${p.provider}${p.method ? ` · ${p.method}` : ''}` },
            { key: 'ref', header: 'Reference', cell: (p) => <code className="text-xs">{p.providerPaymentId ?? p.providerOrderId ?? '—'}</code> },
            { key: 'when', header: 'Date', cell: (p) => fmtDateTime(p.paidAt ?? p.createdAt) },
          ]}
        />
        <Pagination meta={q.data?.pagination} onPage={setPage} />
      </Card>
    </div>
  );
}

function AssignPlan({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const users = useQuery({
    queryKey: ['users', 'assign-search', debounced],
    queryFn: () => api.list<AdminUser>('/users', { search: debounced, limit: 8, role: 'student' }),
    enabled: debounced.length >= 2,
  });
  const [user, setUser] = useState<AdminUser | null>(null);
  const [plan, setPlan] = useState<'free' | 'pro' | 'institution'>('pro');
  const [days, setDays] = useState('30');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const assign = useApiMutation((body: { id: string; plan: string; periodDays?: number }) => api.put(`/subscriptions/users/${body.id}`, { plan: body.plan, ...(body.periodDays ? { periodDays: body.periodDays } : {}) }), ['subscriptions']);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setErrors({});
    setError(null);
    try {
      await assign.mutateAsync({ id: user.id, plan, ...(days ? { periodDays: Number(days) } : {}) });
      toast.success(`${user.name} is now on the ${plan} plan`);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Assign a plan"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="assign-form" disabled={!user} loading={assign.isPending}>
            Assign plan
          </Button>
        </>
      }
    >
      <form id="assign-form" onSubmit={submit} className="space-y-4">
        <Alert tone="amber">This grants paid features without a payment. The change is recorded in the audit log.</Alert>
        {error && <Alert>{error}</Alert>}
        {user ? (
          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2">
            <div>
              <div className="text-sm font-medium">{user.name}</div>
              <div className="text-xs text-slate-500">{user.email}</div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setUser(null)}>
              Change
            </Button>
          </div>
        ) : (
          <Field label="Student" hint="Type at least 2 characters">
            <Input autoFocus placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
            {users.data && (
              <ul className="mt-1 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
                {users.data.items.length ? (
                  users.data.items.map((u) => (
                    <li key={u.id}>
                      <button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-slate-50" onClick={() => setUser(u)}>
                        {u.name} <span className="text-xs text-slate-500">{u.email}</span>
                      </button>
                    </li>
                  ))
                ) : (
                  <li className="px-3 py-2 text-xs text-slate-500">No students found</li>
                )}
              </ul>
            )}
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plan" error={errors.plan}>
            <Select value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}>
              <option value="free">Free</option>
              <option value="pro">Pro</option>
              <option value="institution">Institution</option>
            </Select>
          </Field>
          <Field label="Period (days)" error={errors.periodDays} hint="Leave empty for the plan default">
            <Input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
