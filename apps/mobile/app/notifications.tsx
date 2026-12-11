import type { AppNotification } from '@asp/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { api } from '../src/api';
import { timeAgo } from '../src/format';
import { safeRoute } from '../src/push';
import { colors, font, spacing } from '../src/theme';
import { Body, Empty, ErrorView, Loading, Muted } from '../src/ui';

const icon: Record<string, string> = {
  document_processed: '📄',
  document_failed: '⚠️',
  quiz_ready: '📝',
  exam_result: '🏅',
  flashcard_reminder: '🃏',
  study_session_reminder: '🗓️',
  announcement: '📢',
  subscription: '⭐',
  system: 'ℹ️',
};

export default function Notifications() {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: ['notifications', 'list'],
    queryFn: ({ pageParam }) => api.list<AppNotification>('/notifications', { page: pageParam, limit: 30 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.pagination.hasNextPage ? last.pagination.page + 1 : undefined),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });

  const markRead = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: refresh });
  const markAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: refresh });

  const open = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n._id);
    const route = safeRoute(n.data?.route);
    if (route) router.push(route as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          headerRight: () =>
            items.some((n) => !n.readAt) ? (
              <Pressable onPress={() => markAll.mutate()} hitSlop={8}>
                <Text style={{ color: colors.primary, fontWeight: '600' }}>Mark all read</Text>
              </Pressable>
            ) : null,
        }}
      />
      <FlatList
        data={items}
        keyExtractor={(n) => n._id}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
        ListEmptyComponent={
          q.isLoading ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={() => q.refetch()} /> : <Empty icon="🔔" title="You're all caught up" />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => open(item)}
            style={{
              flexDirection: 'row',
              gap: spacing.md,
              padding: spacing.lg,
              backgroundColor: item.readAt ? colors.card : colors.primarySoft,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <Text style={{ fontSize: 22 }}>{icon[item.type] ?? '🔔'}</Text>
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: item.readAt ? '400' : '700' }}>{item.title}</Body>
              {item.body ? <Muted numberOfLines={3}>{item.body}</Muted> : null}
              <Text style={{ fontSize: font.xs, color: colors.muted, marginTop: 4 }}>{timeAgo(item.createdAt)}</Text>
            </View>
          </Pressable>
        )}
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : undefined}
      />
    </View>
  );
}
