'use client';

import { CheckCircle2, GraduationCap, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Loading } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Landing page for the link in the welcome / verification email. Works signed in or not. */
function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const { status, user, setUser } = useAuth();
  const [state, setState] = useState<'working' | 'done' | 'failed'>(token ? 'working' : 'failed');
  const [message, setMessage] = useState(
    token ? '' : 'This verification link is incomplete. Open the link from your email again.',
  );
  const started = useRef(false); // tokens are single-use: never submit twice (React strict mode)

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api
      .post('/auth/verify-email', { token }, { anonymous: true })
      .then(() => setState('done'))
      .catch((err: unknown) => {
        setState('failed');
        setMessage(errorMessage(err));
      });
  }, [token]);

  // Update the signed-in user so the "verify your email" banner disappears.
  useEffect(() => {
    if (state === 'done' && user && !user.emailVerified) setUser({ ...user, emailVerified: true });
  }, [state, user, setUser]);

  const next =
    status === 'authenticated' ? (
      <Link
        href="/dashboard"
        className="inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
      >
        Go to your dashboard
      </Link>
    ) : (
      <Link
        href="/login"
        className="inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
      >
        Sign in
      </Link>
    );

  if (state === 'working') return <Loading label="Verifying your email…" />;
  if (state === 'done') {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto size-12 text-emerald-500" aria-hidden />
        <h1 className="text-xl font-semibold text-slate-900">Email verified</h1>
        <p className="text-sm text-slate-500">Thanks! Your email address is confirmed.</p>
        {next}
      </div>
    );
  }
  return (
    <div className="space-y-4 text-center">
      <XCircle className="mx-auto size-12 text-red-500" aria-hidden />
      <h1 className="text-xl font-semibold text-slate-900">We couldn’t verify your email</h1>
      <p className="text-sm text-slate-500">{message}</p>
      <p className="text-sm text-slate-500">
        {status === 'authenticated'
          ? 'You can send a new link from the banner on your dashboard.'
          : 'Sign in to send yourself a new link.'}
      </p>
      {next}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center px-4 py-12">
      <div className="mb-8 flex items-center gap-2 text-indigo-600">
        <GraduationCap className="size-8" />
        <span className="text-xl font-semibold text-slate-900">StudyPilot</span>
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Suspense fallback={<Loading />}>
          <Verify />
        </Suspense>
      </div>
    </div>
  );
}
