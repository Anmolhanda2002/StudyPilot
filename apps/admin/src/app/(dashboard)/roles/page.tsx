'use client';

import type { RoleDefinition } from '@asp/shared';
import { Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { RequirePermission } from '@/components/guard';
import { Alert, Badge, Button, Card, Checkbox, ErrorState, PageHeader, Spinner, useConfirm, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation, useGet } from '@/lib/hooks';
import type { PermissionDef } from '@/lib/types';

export default function RolesPage() {
  return (
    <RequirePermission anyOf={['roles:read']}>
      <Roles />
    </RequirePermission>
  );
}

function Roles() {
  const { can } = useAuth();
  const roles = useGet<RoleDefinition[]>(['roles'], '/roles');
  const perms = useGet<PermissionDef[]>(['permissions'], '/permissions');
  const [selected, setSelected] = useState<string>('admin');
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const confirm = useConfirm();
  const toast = useToast();
  const save = useApiMutation(({ key, permissions }: { key: string; permissions: string[] }) => api.patch(`/roles/${key}`, { permissions }), ['roles']);

  const groups = useMemo(() => {
    const m = new Map<string, PermissionDef[]>();
    for (const p of perms.data ?? []) m.set(p.group, [...(m.get(p.group) ?? []), p]);
    return [...m.entries()];
  }, [perms.data]);

  if (roles.isLoading || perms.isLoading) return <Spinner />;
  if (roles.error || perms.error) return <ErrorState error={roles.error ?? perms.error} />;

  const role = roles.data?.find((r) => r.key === selected) ?? roles.data?.[0];
  if (!role) return null;
  const editable = can('roles:manage') && role.key !== 'super_admin';
  const current = draft[role.key] ?? role.permissions;
  const dirty = draft[role.key] !== undefined && [...draft[role.key]!].sort().join() !== [...role.permissions].sort().join();

  const toggle = (key: string, on: boolean) =>
    setDraft((d) => ({ ...d, [role.key]: on ? [...new Set([...current, key])] : current.filter((k) => k !== key) }));

  async function submit() {
    if (!role) return;
    if (!(await confirm({ title: `Update ${role.name} permissions?`, message: 'Changes apply to every user with this role on their next request.', confirmLabel: 'Save', tone: 'primary' }))) return;
    try {
      await save.mutateAsync({ key: role.key, permissions: current });
      setDraft((d) => {
        const { [role.key]: _, ...rest } = d;
        return rest;
      });
      toast.success('Permissions updated');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <>
      <PageHeader title="Roles & permissions" description="System roles and the permissions each one grants." />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <Card padded={false}>
          <ul className="divide-y divide-slate-100">
            {roles.data?.map((r) => (
              <li key={r.key}>
                <button
                  type="button"
                  onClick={() => setSelected(r.key)}
                  className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm ${r.key === role.key ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50'}`}
                >
                  <span>
                    <span className="block font-medium">{r.name}</span>
                    <span className="block text-xs text-slate-500">{r.permissions.length} permissions</span>
                  </span>
                  {r.isSystem && <Badge>system</Badge>}
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card
          title={role.name}
          actions={
            editable && (
              <div className="flex gap-2">
                {dirty && (
                  <Button size="sm" variant="secondary" onClick={() => setDraft((d) => ({ ...d, [role.key]: role.permissions }))}>
                    Reset
                  </Button>
                )}
                <Button size="sm" disabled={!dirty} loading={save.isPending} onClick={() => void submit()}>
                  Save changes
                </Button>
              </div>
            )
          }
        >
          {role.description && <p className="mb-4 text-sm text-slate-500">{role.description}</p>}
          {role.key === 'super_admin' && (
            <div className="mb-4">
              <Alert tone="blue">
                <Lock className="mr-1 inline h-3.5 w-3.5" /> Super admins always hold every permission.
              </Alert>
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            {groups.map(([group, items]) => (
              <div key={group}>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{group}</div>
                <div className="space-y-2">
                  {items.map((p) => (
                    <div key={p.key}>
                      <Checkbox
                        checked={current.includes(p.key)}
                        disabled={!editable}
                        onChange={(v) => toggle(p.key, v)}
                        label={
                          <span>
                            <code className="text-xs text-slate-800">{p.key}</code>
                            <span className="block text-xs text-slate-500">{p.description}</span>
                          </span>
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
