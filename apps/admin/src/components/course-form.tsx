'use client';

import type { Course, Id } from '@asp/shared';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Checkbox, Field, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { useApiMutation, useOptions } from '@/lib/hooks';
import type { ExaminationRow } from '@/lib/types';

export type CourseDetail = Omit<Course, 'examination'> & { examinations?: (Id | { _id: Id; name: string })[] };

export function CourseForm({ course, onClose, onSaved }: { course: CourseDetail | null; onClose: () => void; onSaved?: (c: Course) => void }) {
  const toast = useToast();
  const exams = useOptions<ExaminationRow>('examinations', '/examinations', { includeInactive: 'true' });
  const [form, setForm] = useState({
    title: course?.title ?? '',
    slug: course?.slug ?? '',
    description: course?.description ?? '',
    level: course?.level ?? 'beginner',
    language: course?.language ?? 'en',
    tags: (course?.tags ?? []).join(', '),
    thumbnailUrl: course?.thumbnailUrl ?? '',
    visibility: course?.visibility ?? 'organization',
    examinations: (course?.examinations ?? []).map((e) => (typeof e === 'object' ? e._id : e)),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation((body: object) => (course ? api.patch<Course>(`/courses/${course._id}`, body) : api.post<Course>('/courses', body)), ['courses', 'course']);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    try {
      const saved = await save.mutateAsync(
        clean({
          ...form,
          tags: form.tags
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean),
        }),
      );
      toast.success(course ? 'Course updated' : 'Course created');
      onSaved?.(saved);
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
      size="lg"
      title={course ? 'Edit course' : 'New course'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="course-form" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="course-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {error && !Object.keys(errors).length && (
          <div className="sm:col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
        <Field label="Title" error={errors.title} className="sm:col-span-2">
          <Input required value={form.title} onChange={set('title')} />
        </Field>
        <Field label="Slug" error={errors.slug} hint="Generated from the title if empty">
          <Input value={form.slug} onChange={set('slug')} />
        </Field>
        <Field label="Thumbnail URL" error={errors.thumbnailUrl}>
          <Input type="url" value={form.thumbnailUrl} onChange={set('thumbnailUrl')} placeholder="https://" />
        </Field>
        <Field label="Description" error={errors.description} className="sm:col-span-2">
          <Textarea rows={4} value={form.description} onChange={set('description')} />
        </Field>
        <Field label="Level" error={errors.level}>
          <Select value={form.level} onChange={set('level')}>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </Select>
        </Field>
        <Field label="Language" error={errors.language}>
          <Select value={form.language} onChange={set('language')}>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="pa">Punjabi</option>
          </Select>
        </Field>
        <Field label="Visibility" error={errors.visibility}>
          <Select value={form.visibility} onChange={set('visibility')}>
            <option value="organization">My organization only</option>
            <option value="public">Public (all students)</option>
          </Select>
        </Field>
        <Field label="Tags" error={errors.tags} hint="Comma separated">
          <Input value={form.tags} onChange={set('tags')} />
        </Field>
        <div className="sm:col-span-2">
          <div className="mb-1 text-xs font-medium text-slate-600">Examinations</div>
          <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-md border border-slate-200 p-2 sm:grid-cols-2">
            {exams.data?.length ? (
              exams.data.map((x) => (
                <Checkbox
                  key={x._id}
                  label={x.name}
                  checked={form.examinations.includes(x._id)}
                  onChange={(v) => setForm((f) => ({ ...f, examinations: v ? [...f.examinations, x._id] : f.examinations.filter((id) => id !== x._id) }))}
                />
              ))
            ) : (
              <span className="text-xs text-slate-400">No examinations yet</span>
            )}
          </div>
          {errors.examinations && <span className="mt-1 block text-xs text-red-600">{errors.examinations}</span>}
        </div>
      </form>
    </Modal>
  );
}
