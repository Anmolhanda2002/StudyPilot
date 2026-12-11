'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/catalog/categories', label: 'Exam categories' },
  { href: '/catalog/examinations', label: 'Examinations' },
  { href: '/catalog/courses', label: 'Courses' },
];

export function CatalogTabs() {
  const pathname = usePathname();
  return (
    <div className="mb-4 flex gap-1 border-b border-slate-200">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={clsx(
            '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
            pathname.startsWith(t.href) ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
