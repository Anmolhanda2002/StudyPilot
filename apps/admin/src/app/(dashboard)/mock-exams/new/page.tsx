'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { ExamBuilder } from '@/components/exam-builder';
import { RequirePermission } from '@/components/guard';
import { PageHeader } from '@/components/ui';

export default function NewMockExamPage() {
  return (
    <RequirePermission anyOf={['mock-exams:manage']}>
      <Link href="/mock-exams" className="mb-3 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" /> Mock exams
      </Link>
      <PageHeader title="New mock exam" description="Pick approved questions into sections, then publish when ready." />
      <ExamBuilder exam={null} />
    </RequirePermission>
  );
}
