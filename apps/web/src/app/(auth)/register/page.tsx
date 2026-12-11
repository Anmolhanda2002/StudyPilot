'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, ErrorAlert, Field, Input, Select } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useFormError } from '@/lib/use-form-error';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredLanguage, setLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const form = useFormError();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    form.clear();
    try {
      await register({ name, email, password, preferredLanguage });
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
        <h1 className="text-xl font-semibold text-slate-900">Create your account</h1>
        <p className="mt-1 text-sm text-slate-500">Start studying smarter with an AI tutor, quizzes and mock exams.</p>
      </div>
      <ErrorAlert error={form.banner(['name', 'email', 'password', 'preferredLanguage'])} />
      <Field label="Full name" htmlFor="name" error={form.field('name')}>
        <Input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} invalid={!!form.field('name')} />
      </Field>
      <Field label="Email" htmlFor="email" error={form.field('email')}>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!form.field('email')} />
      </Field>
      <Field label="Password" htmlFor="password" error={form.field('password')} hint="At least 8 characters with upper- and lowercase letters and a number.">
        <Input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} invalid={!!form.field('password')} />
      </Field>
      <Field label="Preferred language" htmlFor="lang">
        <Select id="lang" value={preferredLanguage} onChange={(e) => setLanguage(e.target.value)}>
          <option value="en">English</option>
          <option value="hi">हिन्दी (Hindi)</option>
          <option value="pa">ਪੰਜਾਬੀ (Punjabi)</option>
        </Select>
      </Field>
      <Button type="submit" loading={busy} className="w-full">
        Create account
      </Button>
      <p className="text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-indigo-600 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
