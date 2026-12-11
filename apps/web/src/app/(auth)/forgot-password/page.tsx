'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button, ErrorAlert, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { useFormError } from '@/lib/use-form-error';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const form = useFormError();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    form.clear();
    try {
      const res = await api.post<{ devResetUrl?: string } | null>('/auth/forgot-password', { email }, { anonymous: true });
      setDevLink(res?.devResetUrl ?? null);
      setSent(true);
    } catch (err) {
      form.setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Check your email</h1>
        <p className="text-sm text-slate-500">If an account exists for {email}, we have sent a link to reset your password. The link expires soon.</p>
        {devLink && (
          <div className="rounded-md bg-amber-50 p-3 text-left text-sm text-amber-800 ring-1 ring-inset ring-amber-200">
            <p className="font-medium">Development mode: no email is sent.</p>
            <a href={devLink} className="mt-1 inline-block font-medium text-indigo-600 hover:underline">
              Open the reset link
            </a>
          </div>
        )}
        <Link href="/login" className="inline-block text-sm font-medium text-indigo-600 hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Reset your password</h1>
        <p className="mt-1 text-sm text-slate-500">Enter your email and we’ll send you a reset link.</p>
      </div>
      <ErrorAlert error={form.banner(['email'])} />
      <Field label="Email" htmlFor="email" error={form.field('email')}>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" loading={busy} className="w-full">
        Send reset link
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="font-medium text-indigo-600 hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
