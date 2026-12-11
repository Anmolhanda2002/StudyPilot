import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { clock } from '../../src/format';
import { Palette, QuestionView, type QuestionData } from '../../src/question';
import { colors, spacing } from '../../src/theme';
import { Body, Button, Card, ErrorView, H2, Loading, Muted, Row, Screen, Stat } from '../../src/ui';

interface AttemptView {
  attempt: {
    _id: string;
    quiz: string;
    title: string;
    status: 'in_progress' | 'submitted' | 'expired';
    expiresAt: string | null;
    answers: { question: string; selectedOptionKeys: string[]; timeSpentSeconds: number; isCorrect?: boolean | null; marksAwarded?: number }[];
    result: { score: number | null; maxScore: number | null; correct: number; incorrect: number; unattempted: number; accuracy: number | null; timeSpentSeconds: number } | null;
  };
  questions: QuestionData[];
}

export default function QuizAttemptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['quiz-attempt', id], queryFn: () => api.get<AttemptView>(`/quiz-attempts/${id}`), staleTime: Infinity });
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [index, setIndex] = useState(0);
  const [now, setNow] = useState(Date.now());
  const dirty = useRef(new Set<string>());

  useEffect(() => {
    if (!q.data) return;
    setAnswers(Object.fromEntries(q.data.attempt.answers.map((a) => [String(a.question), a.selectedOptionKeys])));
  }, [q.data]);

  const inProgress = q.data?.attempt.status === 'in_progress';
  const expiresAt = q.data?.attempt.expiresAt ? new Date(q.data.attempt.expiresAt).getTime() : null;

  const payload = useCallback(
    (onlyDirty: boolean) =>
      Object.entries(answers)
        .filter(([qid]) => !onlyDirty || dirty.current.has(qid))
        .map(([question, selectedOptionKeys]) => ({ question, selectedOptionKeys })),
    [answers],
  );

  const save = useCallback(async () => {
    const list = payload(true);
    if (!list.length) return;
    dirty.current.clear();
    try {
      await api.put(`/quiz-attempts/${id}/answers`, { answers: list });
    } catch {
      list.forEach((a) => dirty.current.add(a.question));
    }
  }, [id, payload]);
  const saveRef = useRef(save);
  saveRef.current = save;

  const submit = useMutation({
    mutationFn: () => api.post<AttemptView>(`/quiz-attempts/${id}/submit`, { answers: payload(false) }),
    onSuccess: (view) => {
      qc.setQueryData(['quiz-attempt', id], view);
      void qc.invalidateQueries({ queryKey: ['quiz-attempts'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setIndex(0);
    },
    onError: (e) => Alert.alert('Submit failed', errorMessage(e)),
  });

  // Autosave every 20 s and when leaving the screen.
  useEffect(() => {
    if (!inProgress) return;
    const t = setInterval(() => void saveRef.current(), 20_000);
    return () => {
      clearInterval(t);
      void saveRef.current(); // flush pending answers when leaving the screen
    };
  }, [inProgress]);

  // Countdown; auto-submit at zero.
  useEffect(() => {
    if (!inProgress || !expiresAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [inProgress, expiresAt]);
  const remaining = expiresAt ? Math.max(0, Math.round((expiresAt - now) / 1000)) : null;
  const autoSubmitted = useRef(false);
  useEffect(() => {
    if (remaining === 0 && inProgress && !autoSubmitted.current) {
      autoSubmitted.current = true;
      submit.mutate();
    }
  }, [remaining, inProgress, submit]);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const { attempt, questions } = q.data;
  const question = questions[index];
  const answerOf = (qid: string) => attempt.answers.find((a) => String(a.question) === qid);
  const answeredCount = questions.filter((x) => (answers[x._id] ?? []).length > 0).length;

  const confirmSubmit = () => {
    const left = questions.length - answeredCount;
    Alert.alert('Submit quiz?', left ? `${left} question${left === 1 ? '' : 's'} unanswered.` : 'You answered every question.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Submit', onPress: () => submit.mutate() },
    ]);
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: attempt.title,
          headerRight: () => (remaining != null && inProgress ? <Text style={{ fontWeight: '700', color: remaining < 60 ? colors.danger : colors.text }}>⏱ {clock(remaining)}</Text> : null),
        }}
      />
      {!inProgress && attempt.result ? (
        <>
          <H2>Result</H2>
          <Row gap={spacing.md} style={{ marginTop: spacing.md }}>
            <Stat label="Score" value={`${attempt.result.score ?? 0}/${attempt.result.maxScore ?? 0}`} />
            <Stat label="Accuracy" value={`${attempt.result.accuracy ?? 0}%`} />
          </Row>
          <Card>
            <Body>
              ✅ {attempt.result.correct} correct · ❌ {attempt.result.incorrect} wrong · ⏭ {attempt.result.unattempted} skipped
            </Body>
          </Card>
          <Muted style={{ marginBottom: spacing.sm }}>Review each question below.</Muted>
        </>
      ) : null}

      {question ? (
        <Card>
          <QuestionView
            q={question}
            index={index}
            total={questions.length}
            selected={answers[question._id] ?? []}
            review={!inProgress}
            isCorrect={answerOf(question._id)?.isCorrect}
            marksAwarded={answerOf(question._id)?.marksAwarded}
            onChange={(keys) => {
              dirty.current.add(question._id);
              setAnswers((a) => ({ ...a, [question._id]: keys }));
            }}
          />
        </Card>
      ) : null}

      <Row style={{ marginBottom: spacing.lg }}>
        <Button title="‹ Previous" variant="ghost" style={{ flex: 1 }} disabled={index === 0} onPress={() => setIndex((i) => i - 1)} />
        <Button title="Next ›" variant="ghost" style={{ flex: 1 }} disabled={index >= questions.length - 1} onPress={() => setIndex((i) => i + 1)} />
      </Row>

      <Card>
        <Muted style={{ marginBottom: spacing.sm }}>{inProgress ? `${answeredCount}/${questions.length} answered` : 'Jump to question'}</Muted>
        <Palette
          count={questions.length}
          current={index}
          onJump={setIndex}
          state={(i) => {
            const qq = questions[i]!;
            if (!inProgress) {
              const a = answerOf(qq._id);
              return !a || a.selectedOptionKeys.length === 0 ? 'none' : a.isCorrect ? 'correct' : 'wrong';
            }
            return (answers[qq._id] ?? []).length ? 'answered' : 'none';
          }}
        />
      </Card>
      {inProgress ? (
        <View>
          <Button title="Submit quiz" onPress={confirmSubmit} loading={submit.isPending} />
        </View>
      ) : null}
    </Screen>
  );
}
