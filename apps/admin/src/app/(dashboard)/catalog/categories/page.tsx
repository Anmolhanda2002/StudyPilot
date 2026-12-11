'use client';

import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { CatalogTabs } from '@/components/catalog-tabs';
import { Can, RequirePermission } from '@/components/guard';
import { Alert, Badge, Button, Card, Checkbox, DataTable, Field, Input, Modal, PageHeader, Pagination, Textarea, Toolbar, useConfirm, useToast } from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation, useList } from '@/lib/hooks';
import type { CategoryRow } from '@/lib/types';

export default function CategoriesPage() {
  return (
    <RequirePermission anyOf={['catalog:read']}>
      <Categories />
    </RequirePermission>
  );
}

function Categories() {
  const { can } = useAuth();
  const list = useList<CategoryRow>('categories', '/exam-categories', { includeInactive: 'true' });
  const [editing, setEditing] = useState<CategoryRow | 'new' | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const remove = useApiMutation((id: string) => api.delete(`/exam-categories/${id}`), ['categories']);

  async function del(c: CategoryRow) {
    if (!(await confirm({ title: `Delete ${c.name}?`, message: 'Categories that still contain examinations cannot be deleted.', confirmLabel: 'Delete' }))) return;
    try {
      await remove.mutateAsync(c._id);
      toast.success('Category deleted');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <>
      <PageHeader
        title="Exam catalog"
        description="Categories group examinations (e.g. Engineering → JEE Main)."
        actions={
          <Can permission="catalog:manage">
            <Button onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" /> New category
            </Button>
          </Can>
        }
      />
      <CatalogTabs />
      <Card padded={false}>
        <Toolbar>
          <Input className="w-64" placeholder="Search categories" onChange={(e) => list.setFilter('search', e.target.value)} />
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(c) => c._id}
          columns={[
            { key: 'order', header: '#', cell: (c) => c.order, className: 'w-12 text-slate-400' },
            {
              key: 'name',
              header: 'Category',
              cell: (c) => (
                <div>
                  <div className="font-medium text-slate-900">{c.name}</div>
                  {c.description && <div className="max-w-md truncate text-xs text-slate-500">{c.description}</div>}
                </div>
              ),
            },
            { key: 'slug', header: 'Slug', cell: (c) => <code className="text-xs">{c.slug}</code> },
            { key: 'scope', header: 'Scope', cell: (c) => (c.organization ? <Badge>organization</Badge> : <Badge tone="indigo">platform</Badge>) },
            { key: 'active', header: 'Status', cell: (c) => (c.isActive ? <Badge tone="green">active</Badge> : <Badge>hidden</Badge>) },
            {
              key: 'a',
              header: '',
              className: 'text-right whitespace-nowrap',
              cell: (c) =>
                can('catalog:manage') && (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void del(c)}>
                      Delete
                    </Button>
                  </div>
                ),
            },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {editing && <CategoryForm cat={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CategoryForm({ cat, onClose }: { cat: CategoryRow | null; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: cat?.name ?? '', slug: cat?.slug ?? '', description: cat?.description ?? '', icon: cat?.icon ?? '', order: String(cat?.order ?? 0), isActive: cat?.isActive ?? true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation((body: object) => (cat ? api.patch(`/exam-categories/${cat._id}`, body) : api.post('/exam-categories', body)), ['categories']);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    try {
      await save.mutateAsync(clean({ ...form, order: Number(form.order) || 0 }));
      toast.success('Category saved');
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
      title={cat ? 'Edit category' : 'New category'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="cat-form" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="cat-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {error && !Object.keys(errors).length && (
          <div className="sm:col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
        <Field label="Name" error={errors.name}>
          <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Slug" error={errors.slug} hint="Generated from the name if empty">
          <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
        </Field>
        <Field label="Description" error={errors.description} className="sm:col-span-2">
          <Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Field label="Icon name" error={errors.icon} hint="Optional, e.g. calculator">
          <Input value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} />
        </Field>
        <Field label="Display order" error={errors.order}>
          <Input type="number" min={0} value={form.order} onChange={(e) => setForm({ ...form, order: e.target.value })} />
        </Field>
        <Checkbox label="Visible to students" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />
      </form>
    </Modal>
  );
}
