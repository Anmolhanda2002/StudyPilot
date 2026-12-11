'use client';

import type { Organization, Role } from '@asp/shared';
import { Plus, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Can, RequirePermission } from '@/components/guard';
import {
  Alert,
  Badge,
  Button,
  Card,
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
  fmtDateTime,
  useConfirm,
  useToast,
} from '@/components/ui';
import { api, clean, errorMessage, fieldErrors } from '@/lib/api';
import { ROLE_RANK, useAuth } from '@/lib/auth';
import { useApiMutation, useDebounced, useList, useOptions } from '@/lib/hooks';
import type { AdminUser } from '@/lib/types';

const ROLES: Role[] = ['super_admin', 'admin', 'instructor', 'student'];
const roleTone = { super_admin: 'red', admin: 'indigo', instructor: 'blue', student: 'gray' } as const;

export default function UsersPage() {
  return (
    <RequirePermission anyOf={['users:read']}>
      <Users />
    </RequirePermission>
  );
}

function useAssignableRoles(): Role[] {
  const { user, can, isSuperAdmin } = useAuth();
  if (!user) return [];
  return ROLES.filter((r) => {
    if ((r === 'super_admin' || r === 'admin') && !can('users:assign-admin')) return false;
    return isSuperAdmin || ROLE_RANK[r]! < ROLE_RANK[user.role]!;
  });
}

function Users() {
  const { user: me, isSuperAdmin, can } = useAuth();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const list = useList<AdminUser>('users', '/users', { sort: '-createdAt' });
  const { setFilter } = list;
  useEffect(() => setFilter('search', debounced), [debounced, setFilter]);
  const orgs = useOptions<Organization>('organizations', '/organizations', {}, isSuperAdmin);
  const orgName = (id: string | null) => (id ? (orgs.data?.find((o) => o._id === id)?.name ?? '…') : '—');
  const [editing, setEditing] = useState<AdminUser | 'new' | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const update = useApiMutation(({ id, body }: { id: string; body: object }) => api.patch(`/users/${id}`, body), ['users']);
  const remove = useApiMutation((id: string) => api.delete(`/users/${id}`), ['users']);

  const manageable = (u: AdminUser) => can('users:manage') && u.id !== me?.id && (isSuperAdmin || ROLE_RANK[u.role]! < ROLE_RANK[me?.role ?? 'student']!);

  async function toggleStatus(u: AdminUser) {
    const disable = u.status === 'active';
    if (disable && !(await confirm({ title: 'Disable user?', message: `${u.name} will be signed out everywhere and unable to sign in.`, confirmLabel: 'Disable' }))) return;
    try {
      await update.mutateAsync({ id: u.id, body: { status: disable ? 'disabled' : 'active' } });
      toast.success(disable ? 'User disabled' : 'User enabled');
    } catch (e) {
      toast.error(e);
    }
  }

  async function del(u: AdminUser) {
    if (!(await confirm({ title: 'Delete user?', message: `This removes ${u.name} (${u.email}). Their learning history is kept for reporting but they can no longer sign in.`, confirmLabel: 'Delete' }))) return;
    try {
      await remove.mutateAsync(u.id);
      toast.success('User deleted');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <>
      <PageHeader
        title="Users"
        description="Staff and student accounts in your organization."
        actions={
          <Can permission="users:manage">
            <Button onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" /> New user
            </Button>
          </Can>
        }
      />
      <Card padded={false}>
        <Toolbar>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <Input placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
          </div>
          <Select className="w-40" value={String(list.filters.role ?? '')} onChange={(e) => list.setFilter('role', e.target.value)}>
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r.replace('_', ' ')}
              </option>
            ))}
          </Select>
          <Select className="w-36" value={String(list.filters.status ?? '')} onChange={(e) => list.setFilter('status', e.target.value)}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="disabled">Disabled</option>
          </Select>
          {isSuperAdmin && (
            <Select className="w-48" value={String(list.filters.organization ?? '')} onChange={(e) => list.setFilter('organization', e.target.value)}>
              <option value="">All organizations</option>
              {orgs.data?.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </Select>
          )}
          <Select className="ml-auto w-44" value={String(list.filters.sort ?? '-createdAt')} onChange={(e) => list.setFilter('sort', e.target.value)}>
            <option value="-createdAt">Newest first</option>
            <option value="createdAt">Oldest first</option>
            <option value="name">Name A–Z</option>
            <option value="-lastLoginAt">Recently active</option>
          </Select>
        </Toolbar>
        <DataTable
          rows={list.items}
          loading={list.isFetching}
          error={list.error}
          onRetry={() => void list.refetch()}
          rowKey={(u) => u.id}
          columns={[
            {
              key: 'name',
              header: 'User',
              cell: (u) => (
                <div>
                  <div className="font-medium text-slate-900">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </div>
              ),
            },
            { key: 'role', header: 'Role', cell: (u) => <Badge tone={roleTone[u.role]}>{u.role.replace('_', ' ')}</Badge> },
            { key: 'status', header: 'Status', cell: (u) => <StatusBadge status={u.status} /> },
            ...(isSuperAdmin ? [{ key: 'org', header: 'Organization', cell: (u: AdminUser) => orgName(u.organization) }] : []),
            { key: 'last', header: 'Last sign-in', cell: (u) => fmtDateTime(u.lastLoginAt) },
            { key: 'created', header: 'Joined', cell: (u) => fmtDate(u.createdAt) },
            {
              key: 'actions',
              header: '',
              className: 'text-right whitespace-nowrap',
              cell: (u) =>
                manageable(u) ? (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(u)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void toggleStatus(u)}>
                      {u.status === 'active' ? 'Disable' : 'Enable'}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void del(u)}>
                      Delete
                    </Button>
                  </div>
                ) : null,
            },
          ]}
        />
        <Pagination meta={list.meta} onPage={list.setPage} />
      </Card>
      {editing && <UserForm user={editing === 'new' ? null : editing} orgs={orgs.data ?? []} onClose={() => setEditing(null)} />}
    </>
  );
}

function UserForm({ user, orgs, onClose }: { user: AdminUser | null; orgs: Organization[]; onClose: () => void }) {
  const { isSuperAdmin } = useAuth();
  const roles = useAssignableRoles();
  const toast = useToast();
  const [form, setForm] = useState({
    name: user?.name ?? '',
    email: user?.email ?? '',
    password: '',
    role: user?.role ?? ('student' as Role),
    status: user?.status ?? 'active',
    organization: user?.organization ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation(
    (body: object) => (user ? api.patch(`/users/${user.id}`, body) : api.post('/users', body)),
    ['users'],
  );
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    const body = user
      ? { name: form.name, role: form.role, status: form.status }
      : clean({ name: form.name, email: form.email, password: form.password, role: form.role, organization: isSuperAdmin ? form.organization : undefined });
    try {
      await save.mutateAsync(body);
      toast.success(user ? 'User updated' : 'User created');
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    }
  }

  const roleOptions = user && !roles.includes(user.role) ? [user.role, ...roles] : roles;

  return (
    <Modal
      open
      onClose={onClose}
      title={user ? `Edit ${user.name}` : 'New user'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" loading={save.isPending}>
            {user ? 'Save changes' : 'Create user'}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {error && !Object.keys(errors).length && (
          <div className="sm:col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
        <Field label="Full name" error={errors.name} className="sm:col-span-2">
          <Input required value={form.name} onChange={set('name')} invalid={!!errors.name} />
        </Field>
        {!user && (
          <>
            <Field label="Email" error={errors.email}>
              <Input type="email" required value={form.email} onChange={set('email')} invalid={!!errors.email} />
            </Field>
            <Field label="Initial password" error={errors.password} hint="8+ chars with upper, lower case and a number">
              <Input type="password" required value={form.password} onChange={set('password')} invalid={!!errors.password} autoComplete="new-password" />
            </Field>
          </>
        )}
        <Field label="Role" error={errors.role}>
          <Select value={form.role} onChange={set('role')}>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r.replace('_', ' ')}
              </option>
            ))}
          </Select>
        </Field>
        {user ? (
          <Field label="Status" error={errors.status}>
            <Select value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="disabled">Disabled</option>
            </Select>
          </Field>
        ) : (
          isSuperAdmin && (
            <Field label="Organization" error={errors.organization} hint="Defaults to your organization">
              <Select value={form.organization} onChange={set('organization')}>
                <option value="">My organization</option>
                {orgs.map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
          )
        )}
      </form>
    </Modal>
  );
}
