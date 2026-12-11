'use client';

import type { AuthPayload, User } from '@asp/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Card, CardHeader, ErrorAlert, Field, Input, PageHeader, Select } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ExaminationOption } from '@/lib/types';
import { useFormError } from '@/lib/use-form-error';

const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney'];

export default function SettingsPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" description="Manage your profile, study goals and security." />
      <ProfileForm user={user} />
      <PasswordForm />
      <SessionsCard />
    </div>
  );
}

function ProfileForm({ user }: { user: User }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [preferredLanguage, setLanguage] = useState(user.preferredLanguage);
  const [timezone, setTimezone] = useState(user.timezone);
  const [examGoals, setGoals] = useState<string[]>(user.examGoals.map(String));
  const [dailyGoalMinutes, setDailyGoal] = useState('');
  const form = useFormError();
  const exams = useQuery({ queryKey: ['examinations', 'options'], queryFn: () => api.list<ExaminationOption>('/examinations', { limit: 100 }) });
  const zones = TIMEZONES.includes(user.timezone) ? TIMEZONES : [user.timezone, ...TIMEZONES];

  const save = useMutation({
    mutationFn: () =>
      api.patch<User>('/users/me', {
        name,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        preferredLanguage,
        timezone,
        examGoals,
        ...(dailyGoalMinutes ? { dailyGoalMinutes: Number(dailyGoalMinutes) } : {}),
      }),
    onSuccess: (u) => {
      setUser({ ...user, ...u });
      toast('Profile saved');
    },
    onError: form.setError,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    form.clear();
    save.mutate();
  }

  return (
    <Card>
      <CardHeader title="Profile" subtitle={user.email} />
      <form onSubmit={submit} className="space-y-4 p-5">
        <ErrorAlert error={form.banner(['name', 'phone', 'preferredLanguage', 'timezone', 'examGoals', 'dailyGoalMinutes'])} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="p-name" error={form.field('name')}>
            <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Phone" htmlFor="p-phone" error={form.field('phone')}>
            <Input id="p-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
          </Field>
          <Field label="Language" htmlFor="p-lang">
            <Select id="p-lang" value={preferredLanguage} onChange={(e) => setLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="pa">Punjabi</option>
            </Select>
          </Field>
          <Field label="Timezone" htmlFor="p-tz" error={form.field('timezone')}>
            <Select id="p-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </Select>
          </Field>
          <Field label="Daily study goal (minutes)" htmlFor="p-goal" error={form.field('dailyGoalMinutes')} hint="Leave empty to keep the current goal.">
            <Input id="p-goal" type="number" min={0} max={1440} value={dailyGoalMinutes} onChange={(e) => setDailyGoal(e.target.value)} placeholder="60" />
          </Field>
        </div>
        <Field label="Exam goals" error={form.field('examGoals')} hint="Used to recommend courses and show exam countdowns.">
          <div className="flex flex-wrap gap-2">
            {exams.data?.items.map((e) => {
              const on = examGoals.includes(e._id);
              return (
                <button
                  key={e._id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setGoals(on ? examGoals.filter((x) => x !== e._id) : [...examGoals, e._id].slice(0, 10))}
                  className={`rounded-full px-3 py-1 text-sm font-medium ${on ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                >
                  {e.shortName ?? e.name}
                </button>
              );
            })}
            {exams.data?.items.length === 0 && <span className="text-sm text-slate-500">No examinations available.</span>}
          </div>
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>Save profile</Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordForm() {
  const toast = useToast();
  const { acceptSession } = useAuth();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const form = useFormError();
  const change = useMutation({
    mutationFn: () => api.post<AuthPayload>('/auth/change-password', { currentPassword, newPassword }),
    onSuccess: (payload) => {
      if (payload?.accessToken) acceptSession(payload);
      setCurrent('');
      setNew('');
      toast('Password changed. Other devices were signed out.');
    },
    onError: form.setError,
  });
  return (
    <Card>
      <CardHeader title="Change password" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.clear();
          change.mutate();
        }}
        className="space-y-4 p-5"
      >
        <ErrorAlert error={form.banner(['currentPassword', 'newPassword'])} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Current password" htmlFor="cp-current" error={form.field('currentPassword')}>
            <Input id="cp-current" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label="New password" htmlFor="cp-new" error={form.field('newPassword')}>
            <Input id="cp-new" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNew(e.target.value)} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={change.isPending} disabled={!currentPassword || !newPassword}>Change password</Button>
        </div>
      </form>
    </Card>
  );
}

function SessionsCard() {
  const { logout, logoutAll } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState<'one' | 'all' | null>(null);
  return (
    <Card>
      <CardHeader title="Sessions" />
      <div className="flex flex-wrap gap-3 p-5">
        <Button
          variant="secondary"
          loading={busy === 'one'}
          onClick={async () => {
            setBusy('one');
            await logout();
            router.replace('/login');
          }}
        >
          Sign out
        </Button>
        <Button
          variant="danger"
          loading={busy === 'all'}
          onClick={async () => {
            if (!confirm('Sign out of every device, including this one?')) return;
            setBusy('all');
            await logoutAll();
            router.replace('/login');
          }}
        >
          Sign out of all devices
        </Button>
      </div>
    </Card>
  );
}
