'use client';

import { GraduationCap } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function AuthLayout({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === 'authenticated') router.replace('/dashboard');
  }, [status, router]);

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-4 py-12">
      <div className="mb-8 flex items-center gap-2 text-indigo-600">
        <GraduationCap className="size-8" />
        <span className="text-xl font-semibold text-slate-900">StudyPilot</span>
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        {status === 'loading' ? <Loading /> : children}
      </div>
    </div>
  );
}
