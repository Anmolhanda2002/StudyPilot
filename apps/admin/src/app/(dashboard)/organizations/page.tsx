'use client';

import type { Organization } from '@asp/shared';
import { Plus, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { RequirePermission } from '@/components/guard';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  DataTable,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  Toolbar,
  fmtDate,
  useConfirm,
  useToast,
} from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { useApiMutation, useDebounced, useList } from '@/lib/hooks';

export default function OrganizationsPage() {
  return (
    <RequirePermission anyOf={['organizations:manage']}>
      <Organizations />
    </RequirePermission>
  );
}

function Organizations() {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const list = useList<Organization>('organizations', '/organizations');
  const { setFilter } = list;
  useEffect(() => setFilter('search', debounced), [debounced, setFilter]);
  const [editing, setEditing] = useState<Organization | 'new' | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const update = useApiMutation(({ id, body }: { id: string; body: object }) => api.patch(`/organizations/${id}`, body), ['organizations']);

  async function toggle(o: Organization) {
    const suspend = o.status === 'active';
    if (suspend && !(await confirm({ title: `Suspend ${o.name}?`, message: 'Members of a suspended organization cannot sign in until it is reactivated.', confirmLabel: 'Suspend' }))) return;
    try {
      await update.mutateAsync({ id: o._id, body: { status: suspend ? 'suspended' : 'active' } });
      toast.success(suspend ? 'Organization suspended' : 'Organization reactivated');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <>
      <PageHeader
        title="Organizations"
        description="Tenants on the platform: coaching institutes, schools and the default public organization."
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus className="h-4 w-4" /> New organization
          </Button>
        }
      />
      <Card padded={false}>
        <Toolbar>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <Input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
          </div>
          <Select className="w-36" value={String(list.filters.status ?? '')} onChange={(e) => list.setFilter('status', e.target.value)}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Select>
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          rowKey={(o) => o._id}
          columns={[
            {
              key: 'name',
              header: 'Organization',
              cell: (o) => (
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-900">{o.name}</span>
                  {o.isDefault && <Badge tone="indigo">default</Badge>}
                </div>
              ),
            },
            { key: 'slug', header: 'Slug', cell: (o) => <code className="text-xs">{o.slug}</code> },
            { key: 'contact', header: 'Contact', cell: (o) => o.contactEmail ?? '—' },
            { key: 'reg', header: 'Self sign-up', cell: (o) => (o.settings?.allowSelfRegistration ? 'Allowed' : 'Invite only') },
            { key: 'status', header: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
            { key: 'created', header: 'Created', cell: (o) => fmtDate(o.createdAt) },
            {
              key: 'actions',
              header: '',
              className: 'text-right whitespace-nowrap',
              cell: (o) => (
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(o)}>
                    Edit
                  </Button>
                  {!o.isDefault && (
                    <Button size="sm" variant="ghost" className={o.status === 'active' ? 'text-red-600' : ''} onClick={() => void toggle(o)}>
                      {o.status === 'active' ? 'Suspend' : 'Reactivate'}
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {editing && <OrgForm org={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function OrgForm({ org, onClose }: { org: Organization | null; onClose: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: org?.name ?? '',
    slug: org?.slug ?? '',
    contactEmail: org?.contactEmail ?? '',
    allowSelfRegistration: org?.settings?.allowSelfRegistration ?? false,
    defaultLanguage: org?.settings?.defaultLanguage ?? 'en',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation((body: object) => (org ? api.patch(`/organizations/${org._id}`, body) : api.post('/organizations', body)), ['organizations']);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    const settings = { allowSelfRegistration: form.allowSelfRegistration, defaultLanguage: form.defaultLanguage };
    const body = org
      ? clean({ name: form.name, contactEmail: form.contactEmail, settings })
      : clean({ name: form.name, slug: form.slug, contactEmail: form.contactEmail, settings });
    try {
      await save.mutateAsync(body);
      toast.success(org ? 'Organization updated' : 'Organization created');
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
      title={org ? `Edit ${org.name}` : 'New organization'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="org-form" loading={save.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id="org-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {error && !Object.keys(errors).length && (
          <div className="sm:col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
        <Field label="Name" error={errors.name}>
          <Input
            required
            value={form.name}
            onChange={(e) => {
              const name = e.target.value;
              setForm((f) => ({ ...f, name, slug: org ? f.slug : name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }));
            }}
          />
        </Field>
        <Field label="Slug" error={errors.slug} hint={org ? 'Slugs cannot change' : 'Lower-case letters, digits and dashes'}>
          <Input required value={form.slug} disabled={!!org} onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))} />
        </Field>
        <Field label="Contact email" error={errors.contactEmail}>
          <Input type="email" value={form.contactEmail} onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))} />
        </Field>
        <Field label="Default language" error={errors['settings.defaultLanguage']}>
          <Select value={form.defaultLanguage} onChange={(e) => setForm((f) => ({ ...f, defaultLanguage: e.target.value }))}>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="pa">Punjabi</option>
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Checkbox
            label="Allow students to self-register into this organization"
            checked={form.allowSelfRegistration}
            onChange={(v) => setForm((f) => ({ ...f, allowSelfRegistration: v }))}
          />
        </div>
      </form>
    </Modal>
  );
}
