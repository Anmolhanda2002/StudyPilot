'use client';

import type { Course } from '@asp/shared';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CatalogTabs } from '@/components/catalog-tabs';
import { CourseForm } from '@/components/course-form';
import { Can, RequirePermission } from '@/components/guard';
import { Badge, Button, Card, DataTable, Input, PageHeader, Pagination, Select, StatusBadge, Toolbar, fmtDate } from '@/components/ui';
import { useDebounced, useList, useOptions } from '@/lib/hooks';
import type { ExaminationRow } from '@/lib/types';

export default function CoursesPage() {
  return (
    <RequirePermission anyOf={['catalog:read']}>
      <Courses />
    </RequirePermission>
  );
}

function Courses() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const list = useList<Course>('courses', '/courses', { sort: '-createdAt' });
  const { setFilter } = list;
  useEffect(() => setFilter('search', debounced), [debounced, setFilter]);
  const exams = useOptions<ExaminationRow>('examinations', '/examinations', { includeInactive: 'true' });

  return (
    <>
      <PageHeader
        title="Exam catalog"
        description="Courses organise subjects, chapters and study material."
        actions={
          <Can permission="catalog:manage">
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New course
            </Button>
          </Can>
        }
      />
      <CatalogTabs />
      <Card padded={false}>
        <Toolbar>
          <Input className="w-64" placeholder="Search courses" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select className="w-36" value={String(list.filters.status ?? '')} onChange={(e) => list.setFilter('status', e.target.value)}>
            <option value="">Any status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </Select>
          <Select className="w-40" value={String(list.filters.level ?? '')} onChange={(e) => list.setFilter('level', e.target.value)}>
            <option value="">Any level</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </Select>
          <Select className="w-52" value={String(list.filters.examination ?? '')} onChange={(e) => list.setFilter('examination', e.target.value)}>
            <option value="">All examinations</option>
            {exams.data?.map((x) => (
              <option key={x._id} value={x._id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select className="ml-auto w-40" value={String(list.filters.sort ?? '-createdAt')} onChange={(e) => list.setFilter('sort', e.target.value)}>
            <option value="-createdAt">Newest</option>
            <option value="title">Title A–Z</option>
            <option value="-publishedAt">Recently published</option>
          </Select>
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(c) => c._id}
          onRowClick={(c) => router.push(`/catalog/courses/${c._id}`)}
          columns={[
            {
              key: 'title',
              header: 'Course',
              cell: (c) => (
                <div>
                  <div className="font-medium text-slate-900">{c.title}</div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {c.tags.slice(0, 4).map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </div>
                </div>
              ),
            },
            { key: 'level', header: 'Level', cell: (c) => <span className="capitalize">{c.level}</span> },
            { key: 'lang', header: 'Lang', cell: (c) => c.language.toUpperCase() },
            { key: 'vis', header: 'Visibility', cell: (c) => <Badge tone={c.visibility === 'public' ? 'indigo' : 'gray'}>{c.visibility}</Badge> },
            { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
            { key: 'created', header: 'Created', cell: (c) => fmtDate(c.createdAt) },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {creating && <CourseForm course={null} onClose={() => setCreating(false)} onSaved={(c) => router.push(`/catalog/courses/${c._id}`)} />}
    </>
  );
}
