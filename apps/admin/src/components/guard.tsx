'use client';

import type { Permission } from '@asp/shared';
import { ShieldOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth';

/** Renders children only when the user holds one of the permissions (mirrors the API's authorize()). */
export function RequirePermission({ anyOf, children }: { anyOf: Permission[]; children: ReactNode }) {
  const { can } = useAuth();
  if (anyOf.some((p) => can(p))) return <>{children}</>;
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-20 text-center">
      <ShieldOff className="h-8 w-8 text-slate-300" />
      <div className="text-sm font-medium text-slate-700">You don’t have access to this page</div>
      <div className="text-xs text-slate-500">Ask an administrator for one of: {anyOf.join(', ')}</div>
    </div>
  );
}

/** Inline gate for buttons/actions. */
export function Can({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { can } = useAuth();
  return can(permission) ? <>{children}</> : null;
}
