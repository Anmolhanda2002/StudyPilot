'use client';

import type { Organization } from '@asp/shared';
import { Flame } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RequirePermission } from '@/components/guard';
import { Card, DataTable, Input, PageHeader, Pagination, Select, StatusBadge, Toolbar, fmtDate, fmtNum, fmtPct } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useDebounced, useList, useOptions } from '@/lib/hooks';
import type { StudentRow } from '@/lib/types';

export default function StudentsPage() {
  return (
    <RequirePermission anyOf={['students:read']}>
      <Students />
    </RequirePermission>
  );
}

function Students() {
  const router = useRouter();
  const { isSuperAdmin, user } = useAuth();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const list = useList<StudentRow>('students', '/analytics/students', { sort: 'lastActive' });
  const { setFilter } = list;
  useEffect(() => setFilter('search', debounced), [debounced, setFilter]);
  const orgs = useOptions<Organization>('organizations', '/organizations', {}, isSuperAdmin);

  return (
    <>
      <PageHeader
        title="Students"
        description={user?.role === 'instructor' ? 'Students assigned to you, with their recent performance.' : 'Student engagement and performance across your organization.'}
      />
      <Card padded={false}>
        <Toolbar>
          <Input className="w-64" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          {isSuperAdmin && (
            <Select className="w-48" value={String(list.filters.organization ?? '')} onChange={(e) => list.setFilter('organization', e.target.value)}>
              <option value="">My organization</option>
              {orgs.data?.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </Select>
          )}
          <Select className="ml-auto w-44" value={String(list.filters.sort ?? 'lastActive')} onChange={(e) => list.setFilter('sort', e.target.value)}>
            <option value="lastActive">Recently active</option>
            <option value="accuracy">Lowest accuracy</option>
            <option value="streak">Longest streak</option>
            <option value="name">Name</option>
          </Select>
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(s) => String(s._id)}
          onRowClick={(s) => router.push(`/students/${s._id}`)}
          columns={[
            {
              key: 'name',
              header: 'Student',
              cell: (s) => (
                <div>
                  <div className="font-medium text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500">{s.email}</div>
                </div>
              ),
            },
            { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
            {
              key: 'streak',
              header: 'Streak',
              cell: (s) => (
                <span className="inline-flex items-center gap-1">
                  <Flame className={s.currentStreak ? 'h-3.5 w-3.5 text-orange-500' : 'h-3.5 w-3.5 text-slate-300'} />
                  {s.currentStreak}
                </span>
              ),
            },
            { key: 'mins', header: 'Study time', cell: (s) => `${fmtNum(Math.round(s.totalStudyMinutes / 60))} h`, className: 'text-right' },
            { key: 'q', header: 'Questions', cell: (s) => fmtNum(s.questionsAnswered), className: 'text-right' },
            {
              key: 'acc',
              header: 'Accuracy',
              className: 'text-right',
              cell: (s) => <span className={s.accuracy != null && s.accuracy < 50 ? 'font-medium text-red-600' : ''}>{fmtPct(s.accuracy)}</span>,
            },
            { key: 'last', header: 'Last studied', cell: (s) => fmtDate(s.lastStudyDate) },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
    </>
  );
}
