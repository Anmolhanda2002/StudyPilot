import type { Quiz } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { formatDateTime } from '../../src/format';
import { spacing } from '../../src/theme';
import { Badge, Body, Button, Card, ErrorView, H2, Loading, Muted, Notice, Row, Screen, SectionTitle } from '../../src/ui';

interface AttemptRow {
  _id: string;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  result?: { score: number | null; maxScore: number | null; accuracy: number | null } | null;
}

export default function QuizScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['quiz', id],
    queryFn: () => api.get<Quiz & { questionCount: number }>(`/quizzes/${id}`),
    refetchInterval: (query) => (query.state.data?.status === 'generating' ? 3000 : false),
  });
  const attempts = useQuery({
    queryKey: ['quiz-attempts', id],
    queryFn: () => api.list<AttemptRow>('/quiz-attempts', { quiz: id, limit: 20 }),
    enabled: q.data?.status === 'ready',
  });

  const start = useMutation({
    mutationFn: () => api.post<{ attempt: { _id: string } }>(`/quizzes/${id}/attempts`),
    onSuccess: (v) => {
      void qc.invalidateQueries({ queryKey: ['quiz-attempts', id] });
      router.push(`/quiz-attempts/${v.attempt._id}`);
    },
    onError: (e) => Alert.alert('Could not start', errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/quizzes/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['quizzes'] });
      router.back();
    },
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const quiz = q.data;
  const inProgress = attempts.data?.items.find((a) => a.status === 'in_progress');

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: quiz.title }} />
      <H2>{quiz.title}</H2>
      <Row style={{ marginVertical: spacing.sm, flexWrap: 'wrap' }}>
        <Badge label={quiz.status} tone={quiz.status === 'ready' ? 'success' : quiz.status === 'failed' ? 'danger' : 'warning'} />
        <Badge label={quiz.config.difficulty} />
        {quiz.config.timeLimitMinutes ? <Badge label={`${quiz.config.timeLimitMinutes} min`} /> : <Badge label="Untimed" />}
        {quiz.config.negativeMarking ? <Badge label={`-${quiz.config.negativeMarking} per wrong`} tone="warning" /> : null}
      </Row>
      {quiz.status === 'generating' ? <Notice text="Generating questions… this screen updates automatically." /> : null}
      {quiz.status === 'failed' ? <Notice tone="danger" text={quiz.generation?.error ?? 'Generation failed. Try another source or fewer questions.'} /> : null}
      {quiz.status === 'ready' ? (
        <Card>
          <Body>{quiz.questionCount} questions</Body>
          <Muted style={{ marginBottom: spacing.md }}>Answers are checked when you submit. You can leave and resume an attempt later.</Muted>
          <Button title={inProgress ? 'Resume attempt' : 'Start quiz'} onPress={() => start.mutate()} loading={start.isPending} />
        </Card>
      ) : null}

      {attempts.data?.items.length ? (
        <>
          <SectionTitle title="Attempts" />
          {attempts.data.items.map((a) => (
            <Card key={a._id} onPress={() => router.push(`/quiz-attempts/${a._id}`)} style={{ padding: spacing.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Muted>{formatDateTime(a.submittedAt ?? a.startedAt)}</Muted>
                {a.status === 'in_progress' ? (
                  <Badge label="In progress" tone="warning" />
                ) : (
                  <Badge label={`${a.result?.score ?? 0}/${a.result?.maxScore ?? 0} · ${a.result?.accuracy ?? 0}%`} tone="primary" />
                )}
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      <Button
        title="Delete quiz"
        variant="danger"
        style={{ marginTop: spacing.xl }}
        onPress={() => Alert.alert('Delete this quiz?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() }])}
      />
    </Screen>
  );
}
