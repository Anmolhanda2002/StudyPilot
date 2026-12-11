import type { StudyDocument } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { Alert, FlatList, RefreshControl, View } from 'react-native';
import { api, ApiError, errorMessage } from '../../src/api';
import { bytes, statusTone, timeAgo } from '../../src/format';
import { colors, spacing } from '../../src/theme';
import { Badge, Button, Empty, ErrorView, ListItem, Loading, Muted } from '../../src/ui';

const ACCEPTED = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'text/csv',
  'image/png',
  'image/jpeg',
];

export default function Documents() {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.list<StudyDocument>('/documents', { limit: 50, scope: 'mine' }),
    // Poll while anything is still being processed.
    refetchInterval: (query) => (query.state.data?.items.some((d) => ['uploaded', 'pending', 'processing'].includes(d.status)) ? 4000 : false),
  });

  const upload = useMutation({
    mutationFn: async () => {
      const pick = await DocumentPicker.getDocumentAsync({ type: ACCEPTED, copyToCacheDirectory: true, multiple: false });
      if (pick.canceled || !pick.assets[0]) return null;
      const a = pick.assets[0];
      const form = new FormData();
      // React Native's FormData accepts { uri, name, type } file descriptors; fetch sets the multipart boundary.
      form.append('file', { uri: a.uri, name: a.name, type: a.mimeType ?? 'application/octet-stream' } as unknown as Blob);
      form.append('title', a.name.replace(/\.[^.]+$/, ''));
      return api.post<StudyDocument>('/documents', form);
    },
    onSuccess: (doc) => {
      if (!doc) return;
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        const existing = (e.details as { documentId?: string } | undefined)?.documentId;
        Alert.alert('Already uploaded', 'You have already uploaded this file.', existing ? [{ text: 'Open it', onPress: () => router.push(`/documents/${existing}`) }, { text: 'OK' }] : undefined);
      } else Alert.alert('Upload failed', errorMessage(e));
    },
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={q.data?.items ?? []}
        keyExtractor={(d) => d._id}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={
          <View style={{ padding: spacing.lg }}>
            <Button title="⬆ Upload a document" onPress={() => upload.mutate()} loading={upload.isPending} />
            <Muted style={{ marginTop: spacing.sm, textAlign: 'center' }}>PDF, Word, text or images. Processed documents power the tutor and quizzes.</Muted>
          </View>
        }
        ListEmptyComponent={
          q.isLoading ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={() => q.refetch()} /> : <Empty icon="📄" title="No documents yet" message="Upload your notes or textbooks to study them with AI." />
        }
        renderItem={({ item }) => (
          <ListItem
            title={item.title}
            subtitle={`${bytes(item.sizeBytes)}${item.pageCount ? ` · ${item.pageCount} pages` : ''} · ${timeAgo(item.createdAt)}`}
            onPress={() => router.push(`/documents/${item._id}`)}
            right={<Badge label={item.status} tone={statusTone(item.status)} />}
          />
        )}
      />
    </View>
  );
}
