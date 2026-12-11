import type { DocumentStatus } from '@asp/shared';
import { Loader2 } from 'lucide-react';
import { Badge, type Tone } from './ui';

const TONE: Record<DocumentStatus, Tone> = {
  uploaded: 'slate',
  pending: 'amber',
  processing: 'blue',
  completed: 'green',
  failed: 'red',
  deleted: 'slate',
};
const LABEL: Record<DocumentStatus, string> = {
  uploaded: 'Uploaded',
  pending: 'Queued',
  processing: 'Processing',
  completed: 'Ready',
  failed: 'Failed',
  deleted: 'Deleted',
};

export const isProcessing = (s: string) => s === 'uploaded' || s === 'pending' || s === 'processing';

export function DocStatus({ status }: { status: DocumentStatus }) {
  return (
    <Badge tone={TONE[status] ?? 'slate'}>
      {isProcessing(status) && <Loader2 className="size-3 animate-spin" />}
      {LABEL[status] ?? status}
    </Badge>
  );
}
