'use client';

import { useState } from 'react';
import { Button } from '@/components/ui';
import { useToast } from '@/components/toast';
import { api, errorMessage } from '@/lib/api';

export function DownloadButton({ documentId, fileName, className = 'mt-3' }: { documentId: string; fileName: string; className?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      className={className}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await api.raw('GET', `/documents/${documentId}/download`);
          if (!res.ok) throw new Error('Download failed');
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
        } catch (err) {
          toast(errorMessage(err), 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      Download
    </Button>
  );
}
