'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BookOpen, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge, Card, EmptyState, ErrorAlert, Input, PageHeader, Pagination, Select, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import type { CourseListItem, ExaminationOption } from '@/lib/types';

export default function CoursesPage() {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [level, setLevel] = useState('');
  const [examination, setExamination] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const exams = useQuery({ queryKey: ['examinations', 'options'], queryFn: () => api.list<ExaminationOption>('/examinations', { limit: 100 }) });
  const q = useQuery({
    queryKey: ['courses', { debounced, level, examination, page }],
    queryFn: () => api.list<CourseListItem>('/courses', { search: debounced, level, examination, page, limit: 12 }),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader title="Courses" description="Structured lessons for your target exams." />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Search courses…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" aria-label="Search courses" />
        </div>
        <Select value={examination} onChange={(e) => { setExamination(e.target.value); setPage(1); }} className="sm:w-56" aria-label="Examination">
          <option value="">All examinations</option>
          {exams.data?.items.map((e) => (
            <option key={e._id} value={e._id}>
              {e.shortName ?? e.name}
            </option>
          ))}
        </Select>
        <Select value={level} onChange={(e) => { setLevel(e.target.value); setPage(1); }} className="sm:w-44" aria-label="Level">
          <option value="">All levels</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </Select>
      </div>

      <ErrorAlert error={q.error} onRetry={() => q.refetch()} className="mb-4" />
      {q.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : q.data && q.data.items.length === 0 ? (
        <EmptyState icon={<BookOpen className="size-8" />} title="No courses found" description="Try a different search or filter." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {q.data?.items.map((c) => (
              <Link key={c._id} href={`/courses/${c._id}`} className="group">
                <Card className="flex h-full flex-col overflow-hidden transition group-hover:border-indigo-300 group-hover:shadow-md">
                  <div className="flex h-28 items-center justify-center bg-gradient-to-br from-indigo-500 to-violet-500">
                    {c.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <BookOpen className="size-10 text-white/80" />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="font-semibold text-slate-900 group-hover:text-indigo-700">{c.title}</h3>
                    {c.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{c.description}</p>}
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                      <Badge tone="indigo" className="capitalize">{c.level}</Badge>
                      {c.tags.slice(0, 3).map((t) => (
                        <Badge key={t}>{t}</Badge>
                      ))}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          {q.data && <Pagination page={page} totalPages={q.data.pagination.totalPages} onChange={setPage} />}
        </>
      )}
    </div>
  );
}
