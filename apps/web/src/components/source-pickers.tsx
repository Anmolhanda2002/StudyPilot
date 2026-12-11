'use client';

import type { Chapter, StudyDocument, Subject } from '@asp/shared';
import { useQuery } from '@tanstack/react-query';
import { Field, Select } from './ui';
import { api } from '@/lib/api';
import type { CourseListItem } from '@/lib/types';

export function DocumentSelect({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const q = useQuery({ queryKey: ['documents', 'ready-options'], queryFn: () => api.list<StudyDocument>('/documents', { status: 'completed', limit: 100 }) });
  return (
    <Field label="Document" htmlFor="src-doc" error={error} hint={q.data && q.data.items.length === 0 ? 'Upload and process a document first.' : undefined}>
      <Select id="src-doc" value={value} onChange={(e) => onChange(e.target.value)} disabled={q.isPending}>
        <option value="">{q.isPending ? 'Loading…' : 'Select a document'}</option>
        {q.data?.items.map((d) => (
          <option key={d._id} value={d._id}>
            {d.title}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Course → subject → (optional) chapter cascade. */
export function SyllabusSelect({
  course,
  subject,
  chapter,
  onChange,
  needChapter,
  errors = {},
}: {
  course: string;
  subject: string;
  chapter: string;
  onChange: (v: { course: string; subject: string; chapter: string }) => void;
  needChapter: boolean;
  errors?: { subject?: string; chapter?: string };
}) {
  const courses = useQuery({ queryKey: ['courses', 'options'], queryFn: () => api.list<CourseListItem>('/courses', { limit: 100 }) });
  const subjects = useQuery({ queryKey: ['course', course, 'subjects'], queryFn: () => api.get<Subject[]>(`/courses/${course}/subjects`), enabled: !!course });
  const chapters = useQuery({ queryKey: ['subject', subject, 'chapters'], queryFn: () => api.get<Chapter[]>(`/subjects/${subject}/chapters`), enabled: !!subject && needChapter });
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Course" htmlFor="src-course">
        <Select id="src-course" value={course} onChange={(e) => onChange({ course: e.target.value, subject: '', chapter: '' })}>
          <option value="">Select a course</option>
          {courses.data?.items.map((c) => (
            <option key={c._id} value={c._id}>
              {c.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Subject" htmlFor="src-subject" error={errors.subject}>
        <Select id="src-subject" value={subject} disabled={!course} onChange={(e) => onChange({ course, subject: e.target.value, chapter: '' })}>
          <option value="">Select a subject</option>
          {subjects.data?.map((s) => (
            <option key={s._id} value={s._id}>
              {s.name}
            </option>
          ))}
        </Select>
      </Field>
      {needChapter && (
        <Field label="Chapter" htmlFor="src-chapter" error={errors.chapter}>
          <Select id="src-chapter" value={chapter} disabled={!subject} onChange={(e) => onChange({ course, subject, chapter: e.target.value })}>
            <option value="">Select a chapter</option>
            {chapters.data?.map((c) => (
              <option key={c._id} value={c._id}>
                {c.title}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </div>
  );
}
