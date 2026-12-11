'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, ErrorAlert, Field, Input } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useFormError } from '@/lib/use-form-error';

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useFormError();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    form.clear();
    try {
      await login(email, password);
      router.replace('/dashboard');
    } catch (err) {
      form.setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Welcome back</h1>
        <p className="mt-1 text-sm text-slate-500">Sign in to continue your preparation.</p>
      </div>
      <ErrorAlert error={form.banner(['email', 'password'])} />
      <Field label="Email" htmlFor="email" error={form.field('email')}>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!form.field('email')} />
      </Field>
      <Field label="Password" htmlFor="password" error={form.field('password')}>
        <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-sm font-medium text-indigo-600 hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" loading={busy} className="w-full">
        Sign in
      </Button>
      <p className="text-center text-sm text-slate-500">
        New here?{' '}
        <Link href="/register" className="font-medium text-indigo-600 hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
