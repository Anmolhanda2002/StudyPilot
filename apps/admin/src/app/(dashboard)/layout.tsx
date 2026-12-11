'use client';

import clsx from 'clsx';
import { GraduationCap, LogOut, Menu, UserCircle, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { NAV } from '@/lib/nav';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, status, can, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (status === 'anonymous') router.replace('/login');
  }, [status, router]);
  useEffect(() => setOpen(false), [pathname]);

  if (status !== 'authenticated' || !user) return <Spinner label="Checking your session…" />;

  const items = NAV.filter((n) => n.anyOf.some((p) => can(p)));
  const groups = [...new Set(items.map((i) => i.group))];

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
          <GraduationCap className="h-5 w-5" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold text-white">AI Study</div>
          <div className="text-[11px] text-slate-400">Admin dashboard</div>
        </div>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto px-2 pb-4">
        {groups.map((g) => (
          <div key={g}>
            <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g}</div>
            {items
              .filter((i) => i.group === g)
              .map((i) => {
                const active = i.href === '/' ? pathname === '/' : pathname === i.href || pathname.startsWith(`${i.href}/`) || (i.href === '/catalog/categories' && pathname.startsWith('/catalog/examinations'));
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    className={clsx(
                      'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition',
                      active ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white',
                    )}
                  >
                    <i.icon className="h-4 w-4 shrink-0" />
                    {i.label}
                  </Link>
                );
              })}
          </div>
        ))}
      </div>
      <div className="border-t border-slate-800 p-3">
        <Link href="/profile" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-300 hover:bg-slate-800/60 hover:text-white">
          <UserCircle className="h-4 w-4" />
          <span className="min-w-0 flex-1">
            <span className="block truncate">{user.name}</span>
            <span className="block truncate text-[11px] text-slate-500">{user.role.replace('_', ' ')}</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-1 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-400 hover:bg-slate-800/60 hover:text-white"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 bg-slate-900 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-900">
            <button type="button" className="absolute right-2 top-3 p-1 text-slate-400" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur lg:hidden">
          <button type="button" onClick={() => setOpen(true)} className="rounded p-1 text-slate-600 hover:bg-slate-100" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">AI Study Admin</span>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
