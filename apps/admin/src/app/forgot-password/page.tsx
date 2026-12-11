'use client';

import { GraduationCap } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Field, Input } from '@/components/ui';
import { api, errorMessage, fieldErrors } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const res = await api.post<{ devResetUrl?: string } | null>(
        '/auth/forgot-password',
        { email },
        { anonymous: true },
      );
      setDevLink(res?.devResetUrl ?? null);
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
      setErrors(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-full items-center justify-center bg-gradient-to-br from-slate-100 to-brand-50 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white shadow">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold">Reset your password</h1>
          <p className="text-sm text-slate-500">We’ll email you a link to choose a new password</p>
        </div>
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          {sent ? (
            <>
              <p className="text-sm text-slate-600">
                If a staff account exists for <span className="font-medium">{email}</span>, a reset
                link is on its way. After you set a new password, come back here to sign in.
              </p>
              {devLink && (
                <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-inset ring-amber-200">
                  <p className="font-medium">Development mode: no email is sent.</p>
                  <a
                    href={devLink}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block font-medium text-brand-600 hover:underline"
                  >
                    Open the reset link
                  </a>
                </div>
              )}
            </>
          ) : (
            <form onSubmit={submit} className="space-y-4" noValidate>
              {error && <Alert>{error}</Alert>}
              <Field label="Email" error={errors.email}>
                <Input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  invalid={!!errors.email}
                />
              </Field>
              <Button type="submit" className="w-full" loading={busy}>
                Send reset link
              </Button>
            </form>
          )}
          <p className="text-center text-sm">
            <Link href="/login" className="font-medium text-brand-600 hover:underline">
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
