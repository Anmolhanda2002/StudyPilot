'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';

export function QuestionTabs() {
  const pathname = usePathname();
  const { can } = useAuth();
  const tabs = [
    { href: '/questions', label: 'Questions', show: true },
    { href: '/questions/review', label: 'Review queue', show: can('questions:review') },
    { href: '/questions/banks', label: 'Banks', show: true },
    { href: '/questions/import', label: 'Bulk import', show: can('questions:manage') },
  ].filter((t) => t.show);
  return (
    <div className="mb-4 flex gap-1 border-b border-slate-200">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={clsx('-mb-px border-b-2 px-3 py-2 text-sm font-medium', pathname === t.href ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
