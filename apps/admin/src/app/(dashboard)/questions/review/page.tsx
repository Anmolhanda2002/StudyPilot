'use client';

import { RequirePermission } from '@/components/guard';
import { QuestionList } from '@/components/question-list';

export default function ReviewQueuePage() {
  return (
    <RequirePermission anyOf={['questions:review']}>
      <QuestionList mode="review" />
    </RequirePermission>
  );
}
