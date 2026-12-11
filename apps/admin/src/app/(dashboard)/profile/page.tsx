'use client';

import type { AuthPayload } from '@asp/shared';
import { useState, type FormEvent } from 'react';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, fmtDateTime, useToast } from '@/components/ui';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function ProfilePage() {
  const { user, logout, reload } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSavingName(true);
    try {
      await api.patch('/users/me', { name });
      await reload();
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err);
    } finally {
      setSavingName(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    if (pw.newPassword !== pw.confirm) {
      setErrors({ confirm: 'Passwords do not match' });
      return;
    }
    setBusy(true);
    try {
      // Other sessions are revoked; this one gets fresh tokens (new refresh cookie).
      const res = await api.post<AuthPayload>('/auth/change-password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      if (res?.accessToken) api.tokens.setAccessToken(res.accessToken);
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Password changed. Other sessions were signed out.');
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Your profile" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Account">
          <form onSubmit={saveName} className="space-y-4">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
            </Field>
            <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-sm">
              <dt className="text-slate-500">Email</dt>
              <dd>{user.email}</dd>
              <dt className="text-slate-500">Role</dt>
              <dd>
                <Badge tone="indigo">{user.role.replace('_', ' ')}</Badge>
              </dd>
              <dt className="text-slate-500">Last sign-in</dt>
              <dd>{fmtDateTime(user.lastLoginAt)}</dd>
              <dt className="text-slate-500">Permissions</dt>
              <dd className="flex flex-wrap gap-1">
                {user.permissions?.map((p) => (
                  <code key={p} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">
                    {p}
                  </code>
                ))}
              </dd>
            </dl>
            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => void logout()}>
                Sign out
              </Button>
              <Button type="submit" loading={savingName} disabled={name === user.name}>
                Save
              </Button>
            </div>
          </form>
        </Card>
        <Card title="Change password">
          <form onSubmit={changePassword} className="space-y-4">
            {error && !Object.keys(errors).length && <Alert>{error}</Alert>}
            <Field label="Current password" error={errors.currentPassword}>
              <Input type="password" autoComplete="current-password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            </Field>
            <Field label="New password" error={errors.newPassword} hint="8+ characters with upper, lower case and a number">
              <Input type="password" autoComplete="new-password" required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            </Field>
            <Field label="Confirm new password" error={errors.confirm}>
              <Input type="password" autoComplete="new-password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={busy}>
                Change password
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
