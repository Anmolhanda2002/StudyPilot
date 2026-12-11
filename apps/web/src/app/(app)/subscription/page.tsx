'use client';

import { formatMinor, type MySubscription, type Plan } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, CardHeader, ErrorAlert, Loading, Modal, PageHeader, ProgressBar } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/format';
import type { CheckoutResult, Payment } from '@/lib/types';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayInstance {
  open(): void;
  on(event: string, cb: (r: { error?: { description?: string } }) => void): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the payment window. Check your connection.'));
    document.body.appendChild(s);
  });
}

export default function SubscriptionPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api.get<Plan[]>('/subscriptions/plans') });
  const me = useQuery({ queryKey: ['subscription', 'me'], queryFn: () => api.get<MySubscription>('/subscriptions/me') });
  const payments = useQuery({ queryKey: ['subscription', 'payments'], queryFn: () => api.get<Payment[]>('/subscriptions/me/payments') });

  const refresh = () => qc.invalidateQueries({ queryKey: ['subscription'] });

  const upgrade = useMutation({
    mutationFn: async (plan: 'pro') => {
      const co = await api.post<CheckoutResult>('/subscriptions/checkout', { plan });
      if (co.provider === 'manual') {
        await api.post('/subscriptions/confirm', { paymentId: co.paymentId });
        return true;
      }
      await loadRazorpay();
      return new Promise<boolean>((resolve, reject) => {
        const rzp = new window.Razorpay!({
          key: co.order.keyId,
          order_id: co.order.id,
          amount: co.order.amount,
          currency: co.order.currency,
          name: 'StudyPilot',
          description: 'Pro plan',
          prefill: { name: user?.name, email: user?.email },
          theme: { color: '#4f46e5' },
          handler: (r: RazorpayResponse) => {
            api
              .post('/subscriptions/confirm', {
                paymentId: co.paymentId,
                razorpayOrderId: r.razorpay_order_id,
                razorpayPaymentId: r.razorpay_payment_id,
                razorpaySignature: r.razorpay_signature,
              })
              .then(() => resolve(true), reject);
          },
          modal: { ondismiss: () => resolve(false) },
        });
        rzp.on('payment.failed', (r) => reject(new Error(r.error?.description ?? 'Payment failed')));
        rzp.open();
      });
    },
    onSuccess: (paid) => {
      if (paid) toast('Welcome to Pro! Your plan is active.');
      refresh();
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  const cancel = useMutation({
    mutationFn: () => api.post('/subscriptions/cancel'),
    onSuccess: () => {
      toast('Your plan won’t renew after this period');
      setConfirmCancel(false);
      refresh();
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  if (plans.isPending || me.isPending) return <Loading />;
  const err = plans.error ?? me.error;
  if (err) return <ErrorAlert error={err} onRetry={() => { plans.refetch(); me.refetch(); }} />;
  const sub = me.data!;
  const usage = [
    { label: 'AI requests today', used: sub.usage.aiRequestsToday, limit: sub.limits.aiRequestsPerDay, unit: '' },
    { label: 'Uploads this month', used: sub.usage.uploadsThisMonth, limit: sub.limits.documentUploadsPerMonth, unit: '' },
    { label: 'Storage', used: sub.usage.storageUsedMb, limit: sub.limits.storageMb, unit: ' MB' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Subscription" description="Your plan, usage and billing." />
      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              Current plan: <span className="capitalize">{sub.plan}</span>
              {sub.subscription?.cancelAtPeriodEnd && <Badge tone="amber">Cancels at period end</Badge>}
            </span>
          }
          subtitle={sub.currentPeriodEnd ? `Renews / ends on ${formatDate(sub.currentPeriodEnd)}` : undefined}
          action={
            sub.plan === 'pro' && !sub.subscription?.cancelAtPeriodEnd ? (
              <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(true)}>Cancel plan</Button>
            ) : undefined
          }
        />
        <div className="grid gap-6 p-5 sm:grid-cols-3">
          {usage.map((u) => {
            const pct = u.limit ? (u.used / u.limit) * 100 : 0;
            return (
              <div key={u.label}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-slate-600">{u.label}</span>
                  <span className="font-medium">
                    {u.used}/{u.limit}
                    {u.unit}
                  </span>
                </div>
                <ProgressBar value={pct} tone={pct >= 90 ? 'amber' : 'indigo'} />
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {plans.data?.map((p) => {
          const current = p.key === sub.plan;
          return (
            <Card key={p.key} className={clsx('flex flex-col p-6', p.key === 'pro' && 'ring-2 ring-indigo-500')}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900">{p.name}</h3>
                {current && <Badge tone="green">Current</Badge>}
              </div>
              <p className="mt-1 text-sm text-slate-500">{p.description}</p>
              <p className="mt-4 text-3xl font-semibold text-slate-900">
                {p.priceMinor ? formatMinor(p.priceMinor, p.currency) : p.key === 'institution' ? 'Custom' : 'Free'}
                {p.priceMinor > 0 && <span className="text-sm font-normal text-slate-500"> / {p.periodDays} days</span>}
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-700">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> {f}
                  </li>
                ))}
                <li className="flex gap-2 text-slate-500">
                  <Check className="mt-0.5 size-4 shrink-0 text-slate-300" /> {p.limits.aiRequestsPerDay} AI requests/day, {p.limits.documentUploadsPerMonth} uploads/month
                </li>
              </ul>
              <div className="mt-6">
                {p.key === 'pro' && !current && p.selfServe ? (
                  <Button className="w-full" onClick={() => upgrade.mutate('pro')} loading={upgrade.isPending} disabled={user?.role !== 'student'}>
                    Upgrade to Pro
                  </Button>
                ) : p.key === 'institution' && !current ? (
                  <p className="text-center text-xs text-slate-500">Provided through your institute.</p>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>
      {sub.paymentProvider === 'manual' && <p className="text-xs text-slate-500">Development mode: checkout simulates a successful payment, and no money is charged.</p>}

      <Card>
        <CardHeader title="Payment history" />
        {payments.data && payments.data.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2">Date</th>
                <th className="px-5 py-2">Amount</th>
                <th className="px-5 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.data.map((p) => (
                <tr key={p._id}>
                  <td className="px-5 py-2">{formatDateTime(p.paidAt ?? p.createdAt)}</td>
                  <td className="px-5 py-2">{formatMinor(p.amountMinor, p.currency)}</td>
                  <td className="px-5 py-2">
                    <Badge tone={p.status === 'succeeded' ? 'green' : p.status === 'failed' ? 'red' : 'slate'}>{p.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-5 text-sm text-slate-500">No payments yet.</p>
        )}
      </Card>

      <Modal
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Cancel Pro?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>Keep Pro</Button>
            <Button variant="danger" onClick={() => cancel.mutate()} loading={cancel.isPending}>Cancel plan</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">You’ll keep Pro until {formatDate(sub.currentPeriodEnd)}, then move to the Free plan.</p>
      </Modal>
    </div>
  );
}
