'use client';

import { RequirePermission } from '@/components/guard';
import { QuestionList } from '@/components/question-list';

export default function QuestionsPage() {
  return (
    <RequirePermission anyOf={['questions:read']}>
      <QuestionList mode="all" />
    </RequirePermission>
  );
}
