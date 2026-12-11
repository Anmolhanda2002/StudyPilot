import type { Conversation, StudyDocument } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { bytes, formatDateTime, statusTone } from '../../src/format';
import { Markdown } from '../../src/markdown';
import { spacing } from '../../src/theme';
import { Badge, Button, Card, ErrorView, H2, Loading, Muted, Notice, Row, Screen, SectionTitle } from '../../src/ui';

export default function DocumentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['document', id],
    queryFn: () => api.get<StudyDocument>(`/documents/${id}`),
    refetchInterval: (query) => (['uploaded', 'pending', 'processing'].includes(query.state.data?.status ?? '') ? 3000 : false),
  });

  const summary = useMutation({
    mutationFn: (regenerate: boolean) => api.post<{ summary: string }>(`/documents/${id}/summary`, { regenerate }),
    onSuccess: (r) => qc.setQueryData<StudyDocument>(['document', id], (d) => (d ? { ...d, aiSummary: r.summary } : d)),
    onError: (e) => Alert.alert('Summary failed', errorMessage(e)),
  });

  const ask = useMutation({
    mutationFn: () => api.post<Conversation>('/tutor/conversations', { mode: 'documents', documents: [id], title: q.data?.title.slice(0, 200) }),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      router.push(`/tutor/${c._id}`);
    },
    onError: (e) => Alert.alert('Could not start a chat', errorMessage(e)),
  });

  const flashcards = useMutation({
    mutationFn: () =>
      api.post<{ deck: string; created: number }>('/flashcards/generate', { source: { type: 'document', document: id }, count: 10, deck: q.data?.title.slice(0, 100) }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['flashcards'] });
      Alert.alert('Flashcards created', `${r.created} cards added to "${r.deck}".`, [
        { text: 'Review now', onPress: () => router.push('/flashcards/review') },
        { text: 'OK' },
      ]);
    },
    onError: (e) => Alert.alert('Could not create flashcards', errorMessage(e)),
  });

  const reprocess = useMutation({
    mutationFn: () => api.post(`/documents/${id}/reprocess`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['document', id] }),
    onError: (e) => Alert.alert('Could not reprocess', errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/documents/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['documents'] });
      router.back();
    },
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const ready = d.status === 'completed';
  const busy = ['uploaded', 'pending', 'processing'].includes(d.status);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: d.title }} />
      <H2>{d.title}</H2>
      <Row style={{ marginVertical: spacing.sm, flexWrap: 'wrap' }}>
        <Badge label={d.status} tone={statusTone(d.status)} />
        <Badge label={bytes(d.sizeBytes)} />
        {d.pageCount ? <Badge label={`${d.pageCount} pages`} /> : null}
        {d.ocrApplied ? <Badge label="OCR" /> : null}
      </Row>
      <Muted>Uploaded {formatDateTime(d.createdAt)}</Muted>

      {busy ? <Notice text="Processing… extracting text and building the search index. This updates automatically." /> : null}
      {d.status === 'failed' ? (
        <>
          <Notice tone="danger" text={d.processing?.error ?? 'Processing failed.'} />
          <Button title="Try again" variant="secondary" onPress={() => reprocess.mutate()} loading={reprocess.isPending} />
        </>
      ) : null}

      {ready ? (
        <>
          <Row style={{ marginTop: spacing.lg, flexWrap: 'wrap' }}>
            <Button style={{ flex: 1 }} title="💬 Ask the tutor" onPress={() => ask.mutate()} loading={ask.isPending} />
          </Row>
          <Row style={{ marginTop: spacing.sm }}>
            <Button style={{ flex: 1 }} variant="secondary" title="📝 Quiz" onPress={() => router.push({ pathname: '/quizzes/new', params: { document: id } })} />
            <Button style={{ flex: 1 }} variant="secondary" title="🃏 Flashcards" onPress={() => flashcards.mutate()} loading={flashcards.isPending} />
          </Row>
          <SectionTitle
            title="AI summary"
            action={d.aiSummary ? (summary.isPending ? 'Working…' : 'Regenerate') : undefined}
            onAction={() => !summary.isPending && summary.mutate(true)}
          />
          {d.aiSummary ? (
            <Card>
              <Markdown text={d.aiSummary} />
            </Card>
          ) : (
            <Card>
              <Muted style={{ marginBottom: spacing.md }}>Get key concepts, definitions and likely exam questions.</Muted>
              <Button title="Summarise" onPress={() => summary.mutate(false)} loading={summary.isPending} />
            </Card>
          )}
        </>
      ) : null}

      <Button
        title="Delete document"
        variant="danger"
        style={{ marginTop: spacing.xl }}
        onPress={() =>
          Alert.alert('Delete this document?', 'Its search index and summary are removed too.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
          ])
        }
      />
    </Screen>
  );
}
