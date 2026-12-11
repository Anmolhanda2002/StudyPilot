'use client';

import type { Organization } from '@asp/shared';
import { Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { RequirePermission } from '@/components/guard';
import { Alert, Button, Card, Checkbox, Field, Input, PageHeader, Select, Textarea, useConfirm, useToast } from '@/components/ui';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useOptions } from '@/lib/hooks';

const AUDIENCE = ['student', 'instructor', 'admin'] as const;

export default function AnnouncementsPage() {
  return (
    <RequirePermission anyOf={['users:manage']}>
      <Announcements />
    </RequirePermission>
  );
}

function Announcements() {
  const { isSuperAdmin } = useAuth();
  const orgs = useOptions<Organization>('organizations', '/organizations', {}, isSuperAdmin);
  const confirm = useConfirm();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [roles, setRoles] = useState<string[]>(['student']);
  const [organization, setOrganization] = useState('');
  const [email, setEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!roles.length) {
      setErrors({ roles: 'Choose at least one audience' });
      return;
    }
    const ok = await confirm({
      title: 'Send announcement?',
      message: `This notifies every ${roles.join(', ')} ${organization ? 'in the selected organization' : 'in your organization'} in-app and by push${email ? ' and email' : ''}. It cannot be recalled.`,
      confirmLabel: 'Send',
      tone: 'primary',
    });
    if (!ok) return;
    setBusy(true);
    setErrors({});
    setError(null);
    setSent(null);
    try {
      const res = await api.post<{ recipients?: number; queued?: number } | null>('/notifications/announcements', {
        title,
        body,
        roles,
        ...(organization ? { organization } : {}),
        ...(email ? { email: true } : {}),
      });
      const n = res && (res.recipients ?? res.queued);
      setSent(typeof n === 'number' ? `Announcement sent to ${n} people.` : 'Announcement sent.');
      toast.success('Announcement sent');
      setTitle('');
      setBody('');
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Announcements" description="Broadcast a message to students and staff as an in-app and push notification." />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <form onSubmit={submit} className="space-y-4">
            {sent && <Alert tone="green">{sent}</Alert>}
            {error && !Object.keys(errors).length && <Alert>{error}</Alert>}
            <Field label="Title" error={errors.title}>
              <Input required minLength={3} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Message" error={errors.body} hint={`${body.length}/2000`}>
              <Textarea required rows={6} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
            </Field>
            <div>
              <div className="mb-1 text-xs font-medium text-slate-600">Audience</div>
              <div className="flex flex-wrap gap-4">
                {AUDIENCE.map((r) => (
                  <Checkbox key={r} label={`${r}s`} checked={roles.includes(r)} onChange={(v) => setRoles((x) => (v ? [...x, r] : x.filter((y) => y !== r)))} />
                ))}
              </div>
              {errors.roles && <div className="mt-1 text-xs text-red-600">{errors.roles}</div>}
            </div>
            {isSuperAdmin && (
              <Field label="Organization" error={errors.organization}>
                <Select value={organization} onChange={(e) => setOrganization(e.target.value)}>
                  <option value="">My organization</option>
                  {orgs.data?.map((o) => (
                    <option key={o._id} value={o._id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Checkbox label="Also send by email" checked={email} onChange={setEmail} />
            <div className="flex justify-end">
              <Button type="submit" loading={busy}>
                <Send className="h-4 w-4" /> Send announcement
              </Button>
            </div>
          </form>
        </Card>
        <Card title="Preview">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-sm font-semibold text-slate-900">{title || 'Announcement title'}</div>
            <div className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{body || 'Your message appears here.'}</div>
          </div>
        </Card>
      </div>
    </>
  );
}
