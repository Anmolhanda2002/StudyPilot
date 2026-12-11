import type { Conversation, TutorLanguage } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, RefreshControl, View } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { timeAgo } from '../../src/format';
import { colors, spacing } from '../../src/theme';
import { Button, Card, ChipGroup, Empty, ErrorView, ListItem, Loading, Muted } from '../../src/ui';

const LANGS: { value: TutorLanguage; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'pa', label: 'ਪੰਜਾਬੀ' },
];

export default function TutorTab() {
  const router = useRouter();
  const qc = useQueryClient();
  const [language, setLanguage] = useState<TutorLanguage>('en');
  const q = useQuery({ queryKey: ['conversations'], queryFn: () => api.list<Conversation>('/tutor/conversations', { limit: 50 }) });

  const create = useMutation({
    mutationFn: () => api.post<Conversation>('/tutor/conversations', { mode: 'general', language }),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      router.push(`/tutor/${c._id}`);
    },
    onError: (e) => Alert.alert('Could not start a chat', errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/tutor/conversations/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }),
  });

  const confirmDelete = (c: Conversation) =>
    Alert.alert('Delete conversation?', c.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(c._id) },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={q.data?.items ?? []}
        keyExtractor={(c) => c._id}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListHeaderComponent={
          <Card style={{ margin: spacing.lg }}>
            <Muted style={{ marginBottom: spacing.sm }}>Ask anything. To chat about your notes, open a document and tap "Ask the tutor".</Muted>
            <ChipGroup options={LANGS} value={language} onChange={setLanguage} />
            <Button title="New chat" onPress={() => create.mutate()} loading={create.isPending} />
          </Card>
        }
        ListEmptyComponent={
          q.isLoading ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={() => q.refetch()} /> : <Empty icon="💬" title="No conversations yet" message="Start a chat with your AI tutor." />
        }
        renderItem={({ item }) => (
          <ListItem
            title={item.title}
            subtitle={`${item.mode === 'documents' ? '📄 Documents · ' : item.mode === 'course' ? '📖 Course · ' : ''}${item.messageCount} messages · ${timeAgo(item.lastMessageAt ?? item.createdAt)}`}
            onPress={() => router.push(`/tutor/${item._id}`)}
            right={<Button title="🗑" small variant="ghost" onPress={() => confirmDelete(item)} />}
          />
        )}
      />
    </View>
  );
}
