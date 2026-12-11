import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { formatDateTime } from '../../src/format';
import { Markdown } from '../../src/markdown';
import { spacing } from '../../src/theme';
import { Badge, Body, Button, Card, ErrorView, H2, Loading, Muted, Notice, Row, Screen, SectionTitle, Stat } from '../../src/ui';

interface Overview {
  _id: string;
  title: string;
  description?: string;
  instructions?: string;
  durationMinutes: number;
  totalMarks: number;
  passingMarks: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  questionCount: number;
  sections: { _id: string; name: string; questionCount: number; marksPerQuestion: number; negativeMarksPerQuestion: number }[];
  attempts: { _id: string; attemptNumber: number; status: string; startedAt: string; submittedAt: string | null; score: number | null }[];
  attemptsRemaining: number;
}

export default function ExamOverview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mock-exam', id], queryFn: () => api.get<Overview>(`/mock-exams/${id}`) });

  const start = useMutation({
    mutationFn: () => api.post<{ attempt: { _id: string } }>(`/mock-exams/${id}/attempts`),
    onSuccess: (v) => {
      void qc.invalidateQueries({ queryKey: ['mock-exam', id] });
      void qc.invalidateQueries({ queryKey: ['exam-attempts'] });
      router.push(`/exams/attempts/${v.attempt._id}`);
    },
    onError: (e) => Alert.alert('Cannot start exam', errorMessage(e)),
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  const inProgress = e.attempts.find((a) => a.status === 'in_progress');
  const notOpen = e.availableFrom && new Date(e.availableFrom) > new Date();

  const begin = () =>
    inProgress
      ? start.mutate()
      : Alert.alert('Start exam?', `The ${e.durationMinutes}-minute timer starts now and keeps running if you leave the app.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Start', onPress: () => start.mutate() },
        ]);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: e.title }} />
      <H2>{e.title}</H2>
      {e.description ? <Muted style={{ marginTop: spacing.xs }}>{e.description}</Muted> : null}
      <Row gap={spacing.md} style={{ marginTop: spacing.lg }}>
        <Stat label="Duration" value={`${e.durationMinutes}m`} />
        <Stat label="Questions" value={e.questionCount} />
        <Stat label="Marks" value={e.totalMarks} hint={e.passingMarks != null ? `Pass ${e.passingMarks}` : undefined} />
      </Row>
      <SectionTitle title="Sections" />
      {e.sections.map((s) => (
        <Card key={s._id} style={{ padding: spacing.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ fontWeight: '600', flex: 1 }}>{s.name}</Body>
            <Muted>
              {s.questionCount} Q · +{s.marksPerQuestion}
              {s.negativeMarksPerQuestion ? ` / -${s.negativeMarksPerQuestion}` : ''}
            </Muted>
          </Row>
        </Card>
      ))}
      {e.instructions ? (
        <>
          <SectionTitle title="Instructions" />
          <Card>
            <Markdown text={e.instructions} />
          </Card>
        </>
      ) : null}
      {notOpen ? <Notice tone="warning" text={`Opens ${formatDateTime(e.availableFrom)}`} /> : null}
      {e.availableUntil ? <Muted style={{ marginBottom: spacing.md }}>Closes {formatDateTime(e.availableUntil)}</Muted> : null}
      {inProgress || e.attemptsRemaining > 0 ? (
        <Button title={inProgress ? 'Resume attempt' : 'Start exam'} onPress={begin} loading={start.isPending} disabled={!!notOpen && !inProgress} />
      ) : (
        <Notice text="You have used all attempts for this exam." />
      )}
      {e.attempts.length ? (
        <>
          <SectionTitle title="Your attempts" />
          {e.attempts.map((a) => (
            <Card key={a._id} onPress={() => router.push(`/exams/attempts/${a._id}`)} style={{ padding: spacing.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Body>Attempt {a.attemptNumber}</Body>
                {a.status === 'in_progress' ? (
                  <Badge label="In progress" tone="warning" />
                ) : a.score != null ? (
                  <Badge label={`${a.score}/${e.totalMarks}`} tone="primary" />
                ) : (
                  <Badge label="Result pending" />
                )}
              </Row>
              <Muted>{formatDateTime(a.submittedAt ?? a.startedAt)}</Muted>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
