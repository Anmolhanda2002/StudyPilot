'use client';

import { MailWarning, X } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Reminds a signed-in user to confirm their email, with a "resend" action. */
export function VerifyEmailBanner() {
  const { user } = useAuth();
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);

  if (!user || user.emailVerified || hidden) return null;

  async function resend() {
    setBusy(true);
    setNote(null);
    try {
      const res = await api.post<{ devVerifyUrl?: string } | null>('/auth/resend-verification');
      setDevLink(res?.devVerifyUrl ?? null);
      setNote(`We sent a new link to ${user!.email}.`);
    } catch (err) {
      setNote(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:px-6 lg:px-8"
      role="status"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1">
        <MailWarning className="size-4 shrink-0" aria-hidden />
        <span>
          Please verify your email address. We sent a link to{' '}
          <span className="font-medium">{user.email}</span>.
        </span>
        <button
          type="button"
          onClick={resend}
          disabled={busy}
          className="font-medium text-indigo-700 underline-offset-2 hover:underline disabled:opacity-50"
        >
          {busy ? 'Sending…' : 'Resend email'}
        </button>
        {note && <span className="text-amber-800">{note}</span>}
        {devLink && (
          <a href={devLink} className="font-medium text-indigo-700 hover:underline">
            Development mode, no email sent: open the link
          </a>
        )}
        <button
          type="button"
          onClick={() => setHidden(true)}
          className="ml-auto rounded p-1 text-amber-700 hover:bg-amber-100"
          aria-label="Dismiss"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
