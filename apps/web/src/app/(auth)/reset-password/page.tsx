'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Button, ErrorAlert, Field, Input, Loading } from '@/components/ui';
import { api } from '@/lib/api';
import { useFormError } from '@/lib/use-form-error';

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const form = useFormError();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setBusy(true);
    form.clear();
    try {
      await api.post('/auth/reset-password', { token, password }, { anonymous: true });
      setDone(true);
    } catch (err) {
      form.setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-xl font-semibold">Invalid reset link</h1>
        <p className="text-sm text-slate-500">This link is missing its token. Request a new one.</p>
        <Link href="/forgot-password" className="text-sm font-medium text-indigo-600 hover:underline">
          Request a new link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-xl font-semibold">Password updated</h1>
        <p className="text-sm text-slate-500">You can now sign in with your new password.</p>
        <Link href="/login" className="text-sm font-medium text-indigo-600 hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <h1 className="text-xl font-semibold text-slate-900">Choose a new password</h1>
      <ErrorAlert error={form.banner(['password'])} />
      <Field label="New password" htmlFor="password" error={form.field('password')}>
        <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="Confirm password" htmlFor="confirm" error={mismatch ? 'Passwords do not match' : undefined}>
        <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" loading={busy} className="w-full">
        Update password
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ResetForm />
    </Suspense>
  );
}
