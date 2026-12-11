import type { StudyMaterial } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert, Linking } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { refId } from '../../src/format';
import { Markdown } from '../../src/markdown';
import { spacing } from '../../src/theme';
import { Badge, Button, Card, ErrorView, H2, Loading, Muted, Row, Screen } from '../../src/ui';

interface Progress {
  completedMaterials: string[];
  bookmarkedMaterials: string[];
}

export default function MaterialScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['material', id], queryFn: () => api.get<StudyMaterial>(`/materials/${id}`) });
  const courseId = q.data ? refId(q.data.course) : null;
  const progress = useQuery({
    queryKey: ['course-progress', courseId],
    queryFn: () => api.get<Progress>(`/courses/${courseId}/progress`),
    enabled: !!courseId,
  });
  const completed = !!progress.data?.completedMaterials?.map(String).includes(String(id));
  const bookmarked = !!progress.data?.bookmarkedMaterials?.map(String).includes(String(id));

  const flag = useMutation({
    mutationFn: ({ kind, on }: { kind: 'complete' | 'bookmark'; on: boolean }) =>
      on ? api.post(`/materials/${id}/${kind}`) : api.delete(`/materials/${id}/${kind}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['course-progress', courseId] });
      void qc.invalidateQueries({ queryKey: ['curriculum', courseId] });
    },
    onError: (e) => Alert.alert('Could not update', errorMessage(e)),
  });

  // Log time spent reading (counts toward streak and daily goal).
  const opened = useRef(Date.now());
  useEffect(() => {
    if (!courseId) return;
    return () => {
      const mins = Math.floor((Date.now() - opened.current) / 60_000);
      if (mins >= 1) void api.post('/progress/study-time', { minutes: Math.min(mins, 600), course: courseId }).catch(() => undefined);
    };
  }, [courseId]);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const m = q.data;

  return (
    <Screen>
      <Stack.Screen options={{ title: m.title }} />
      <H2>{m.title}</H2>
      <Row style={{ marginVertical: spacing.sm }}>
        <Badge label={m.type} tone="primary" />
        {completed ? <Badge label="Completed" tone="success" /> : null}
      </Row>

      {m.type === 'note' && m.content ? (
        <Card>
          <Markdown text={m.content} />
        </Card>
      ) : null}
      {(m.type === 'video' || m.type === 'link') && m.url ? (
        <Card>
          <Muted style={{ marginBottom: spacing.sm }} numberOfLines={2}>
            {m.url}
          </Muted>
          <Button title={m.type === 'video' ? 'Watch video' : 'Open link'} onPress={() => void Linking.openURL(m.url!)} />
        </Card>
      ) : null}
      {m.type === 'document' && m.document ? (
        <Card>
          <Muted style={{ marginBottom: spacing.sm }}>This material is a document. Open it to read the AI summary or ask the tutor about it.</Muted>
          <Button title="Open document" onPress={() => router.push(`/documents/${refId(m.document)}`)} />
        </Card>
      ) : null}
      {m.aiSummary ? (
        <Card>
          <Muted style={{ fontWeight: '600', marginBottom: spacing.xs }}>AI summary</Muted>
          <Markdown text={m.aiSummary} />
        </Card>
      ) : null}

      <Row style={{ marginTop: spacing.md }}>
        <Button
          style={{ flex: 1 }}
          title={completed ? 'Completed ✓' : 'Mark complete'}
          variant={completed ? 'secondary' : 'primary'}
          loading={flag.isPending && flag.variables?.kind === 'complete'}
          onPress={() => flag.mutate({ kind: 'complete', on: !completed })}
        />
        <Button
          style={{ flex: 1 }}
          title={bookmarked ? '🔖 Saved' : 'Bookmark'}
          variant="ghost"
          loading={flag.isPending && flag.variables?.kind === 'bookmark'}
          onPress={() => flag.mutate({ kind: 'bookmark', on: !bookmarked })}
        />
      </Row>
    </Screen>
  );
}
