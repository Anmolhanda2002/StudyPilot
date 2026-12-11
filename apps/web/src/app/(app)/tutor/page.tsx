'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { TutorWorkspace } from '@/components/tutor-workspace';
import { Loading } from '@/components/ui';

function Inner() {
  const document = useSearchParams().get('document') ?? undefined;
  return <TutorWorkspace initialDocument={document} />;
}

export default function TutorPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Inner />
    </Suspense>
  );
}
