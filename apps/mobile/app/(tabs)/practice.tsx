import type { MockExam, Quiz } from '@asp/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../src/api';
import { formatDate, timeAgo } from '../../src/format';
import { spacing } from '../../src/theme';
import { Badge, Body, Button, Card, ChipGroup, Empty, ErrorView, Loading, Muted, Row, Screen, SectionTitle } from '../../src/ui';

type Tab = 'quizzes' | 'exams';

interface AttemptRow {
  _id: string;
  mockExam: { _id: string; title: string; showResultsImmediately?: boolean; availableUntil?: string | null } | string;
  status: string;
  submittedAt: string | null;
  result?: { score: number | null; maxScore: number | null } | null;
}

export default function Practice() {
  const [tab, setTab] = useState<Tab>('quizzes');
  return (
    <Screen padded={false} scroll={false}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
        <ChipGroup
          options={[
            { value: 'quizzes', label: '📝 Quizzes' },
            { value: 'exams', label: '⏱️ Mock exams' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === 'quizzes' ? <Quizzes /> : <Exams />}
    </Screen>
  );
}

function Quizzes() {
  const router = useRouter();
  const q = useQuery({
    queryKey: ['quizzes'],
    queryFn: () => api.list<Quiz & { questionCount?: number }>('/quizzes', { limit: 50 }),
    refetchInterval: (query) => (query.state.data?.items.some((x) => x.status === 'generating') ? 4000 : false),
  });
  return (
    <Screen edges={[]} refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Button title="＋ Create a quiz" onPress={() => router.push('/quizzes/new')} style={{ marginBottom: spacing.lg }} />
      {q.isLoading ? <Loading /> : null}
      {q.error ? <ErrorView error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.data && q.data.items.length === 0 ? <Empty icon="📝" title="No quizzes yet" message="Generate one from a topic, your documents or the question bank." /> : null}
      {q.data?.items.map((quiz) => (
        <Card key={quiz._id} onPress={() => router.push(`/quizzes/${quiz._id}`)}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Body style={{ fontWeight: '600', flex: 1 }}>{quiz.title}</Body>
            <Badge label={quiz.status} tone={quiz.status === 'ready' ? 'success' : quiz.status === 'failed' ? 'danger' : 'warning'} />
          </Row>
          <Muted>
            {quiz.config.numQuestions} questions · {quiz.config.difficulty} · {quiz.source.type.replace('_', ' ')} · {timeAgo(quiz.createdAt)}
          </Muted>
        </Card>
      ))}
    </Screen>
  );
}

/** Mirrors the API's rule: scores are visible immediately, or once the exam window has closed. */
function resultsVisible(a: AttemptRow) {
  if (typeof a.mockExam !== 'object') return false;
  return !!a.mockExam.showResultsImmediately || (!!a.mockExam.availableUntil && new Date(a.mockExam.availableUntil) < new Date());
}

function Exams() {
  const router = useRouter();
  const exams = useQuery({ queryKey: ['mock-exams'], queryFn: () => api.list<MockExam & { questionCount?: number }>('/mock-exams', { limit: 50 }) });
  const attempts = useQuery({ queryKey: ['exam-attempts'], queryFn: () => api.list<AttemptRow>('/exam-attempts', { limit: 20 }) });
  const refetch = () => {
    void exams.refetch();
    void attempts.refetch();
  };
  return (
    <Screen edges={[]} refreshing={exams.isRefetching} onRefresh={refetch}>
      {exams.isLoading ? <Loading /> : null}
      {exams.error ? <ErrorView error={exams.error} onRetry={refetch} /> : null}
      {exams.data && exams.data.items.length === 0 ? <Empty icon="⏱️" title="No mock exams available" message="Your institute will publish exams here." /> : null}
      {exams.data?.items.map((e) => (
        <Card key={e._id} onPress={() => router.push(`/exams/${e._id}`)}>
          <Body style={{ fontWeight: '600' }}>{e.title}</Body>
          <Muted>
            {e.durationMinutes} min · {e.totalMarks} marks
            {e.availableUntil ? ` · until ${formatDate(e.availableUntil)}` : ''}
          </Muted>
        </Card>
      ))}
      {attempts.data?.items.length ? (
        <>
          <SectionTitle title="My attempts" />
          {attempts.data.items.map((a) => (
            <Card key={a._id} onPress={() => router.push(`/exams/attempts/${a._id}`)} style={{ padding: spacing.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Body style={{ flex: 1 }} numberOfLines={1}>
                  {typeof a.mockExam === 'object' ? a.mockExam.title : 'Mock exam'}
                </Body>
                {a.status === 'in_progress' ? (
                  <Badge label="In progress" tone="warning" />
                ) : a.result?.score != null && resultsVisible(a) ? (
                  <Badge label={`${a.result.score}/${a.result.maxScore ?? '?'}`} tone="primary" />
                ) : (
                  <Badge label="Submitted" />
                )}
              </Row>
              <Muted>{a.submittedAt ? formatDate(a.submittedAt) : 'Resume to continue'}</Muted>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
