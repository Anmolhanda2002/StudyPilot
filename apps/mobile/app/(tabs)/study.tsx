import type { Course } from '@asp/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { api } from '../../src/api';
import { colors, spacing } from '../../src/theme';
import { Badge, Body, Card, Empty, ErrorView, Field, Loading, Muted, Row } from '../../src/ui';

export default function Study() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['courses', search],
    queryFn: ({ pageParam }) => api.list<Course>('/courses', { page: pageParam, limit: 20, search: search.trim() || undefined, status: 'published' }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.pagination.hasNextPage ? last.pagination.page + 1 : undefined),
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={items}
        keyExtractor={(c) => c._id}
        contentContainerStyle={{ padding: spacing.lg }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
        ListHeaderComponent={
          <>
            <Field placeholder="Search courses" value={search} onChangeText={setSearch} autoCorrect={false} returnKeyType="search" />
            <Row style={{ marginBottom: spacing.md, gap: spacing.sm, flexWrap: 'wrap' }}>
              <Card onPress={() => router.push('/documents')} style={{ flex: 1, padding: spacing.md, marginBottom: 0 }}>
                <Body style={{ fontWeight: '600' }}>📄 My documents</Body>
              </Card>
              <Card onPress={() => router.push('/flashcards')} style={{ flex: 1, padding: spacing.md, marginBottom: 0 }}>
                <Body style={{ fontWeight: '600' }}>🃏 Flashcards</Body>
              </Card>
            </Row>
            <Card onPress={() => router.push('/planner')} style={{ padding: spacing.md }}>
              <Body style={{ fontWeight: '600' }}>🗓️ Study planner</Body>
            </Card>
          </>
        }
        ListEmptyComponent={
          q.isLoading ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={() => q.refetch()} /> : <Empty icon="📚" title="No courses found" message="Try another search." />
        }
        renderItem={({ item }) => (
          <Card onPress={() => router.push(`/courses/${item._id}`)}>
            <Body style={{ fontWeight: '600' }}>{item.title}</Body>
            {item.description ? (
              <Muted numberOfLines={2} style={{ marginTop: 2 }}>
                {item.description}
              </Muted>
            ) : null}
            <Row style={{ marginTop: spacing.sm }}>
              <Badge label={item.level} tone="primary" />
              {item.language ? <Badge label={item.language.toUpperCase()} /> : null}
            </Row>
          </Card>
        )}
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : undefined}
      />
    </View>
  );
}
