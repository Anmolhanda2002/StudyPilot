'use client';

import { useParams } from 'next/navigation';
import { TutorWorkspace } from '@/components/tutor-workspace';

export default function ConversationPage() {
  const { id } = useParams<{ id: string }>();
  return <TutorWorkspace conversationId={id} />;
}
