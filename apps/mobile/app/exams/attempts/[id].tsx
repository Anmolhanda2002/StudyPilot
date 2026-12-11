import type { ScoreBreakdown } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api, errorMessage } from '../../../src/api';
import { clock } from '../../../src/format';
import { Markdown } from '../../../src/markdown';
import { Palette, QuestionView, type QuestionData } from '../../../src/question';
import { colors, spacing } from '../../../src/theme';
import { Badge, Body, Button, Card, Chip, ErrorView, H2, Loading, Muted, Notice, ProgressBar, Row, Screen, SectionTitle, Stat } from '../../../src/ui';

interface ExamAnswerView {
  question: string;
  section: string | null;
  selectedOptionKeys: string[];
  markedForReview: boolean;
  visited: boolean;
  timeSpentSeconds: number;
  isCorrect?: boolean | null;
  marksAwarded?: number;
}
interface ExamView {
  attempt: {
    _id: string;
    mockExam: string;
    title: string;
    status: 'in_progress' | 'submitted' | 'auto_submitted';
    remainingSeconds: number;
    answers: ExamAnswerView[];
    result: {
      score: number | null;
      maxScore: number | null;
      correct: number;
      incorrect: number;
      unattempted: number;
      accuracy: number | null;
      passed: boolean | null;
      sectionScores: ScoreBreakdown[];
      topicScores: ScoreBreakdown[];
      aiSuggestions: string | null;
    } | null;
    resultPending: boolean;
  };
  sections: { _id: string; name: string }[];
  questions: (QuestionData & { index: number; section: string | null })[];
  rank?: { position: number; outOf: number; percentile: number } | null;
}

type Local = Record<string, { keys: string[]; marked: boolean; visited: boolean }>;

export default function ExamAttemptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ['exam-attempt', id];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const view = await api.get<ExamView>(`/exam-attempts/${id}`);
      if (view.attempt.status !== 'in_progress' && view.attempt.result) return api.get<ExamView>(`/exam-attempts/${id}/result`);
      return view;
    },
    staleTime: Infinity,
  });
  const [local, setLocal] = useState<Local>({});
  const [index, setIndex] = useState(0);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const dirty = useRef(new Set<string>());

  useEffect(() => {
    if (!q.data) return;
    setLocal(Object.fromEntries(q.data.attempt.answers.map((a) => [String(a.question), { keys: a.selectedOptionKeys, marked: a.markedForReview, visited: a.visited }])));
    // The server sends the remaining time, so device clock skew doesn't matter.
    if (q.data.attempt.status === 'in_progress') setDeadline(Date.now() + q.data.attempt.remainingSeconds * 1000);
  }, [q.data]);

  const inProgress = q.data?.attempt.status === 'in_progress';
  const questions = useMemo(() => q.data?.questions ?? [], [q.data]);
  const question = questions[index];

  // Mark the current question visited.
  useEffect(() => {
    if (!inProgress || !question) return;
    setLocal((l) => {
      const cur = l[question._id] ?? { keys: [], marked: false, visited: false };
      if (cur.visited) return l;
      dirty.current.add(question._id);
      return { ...l, [question._id]: { ...cur, visited: true } };
    });
  }, [inProgress, question]);

  const toPayload = useCallback(
    (ids: string[]) =>
      ids.map((qid) => {
        const v = local[qid] ?? { keys: [], marked: false, visited: true };
        return { question: qid, selectedOptionKeys: v.keys, markedForReview: v.marked, visited: v.visited };
      }),
    [local],
  );

  const save = useCallback(async () => {
    const ids = [...dirty.current];
    if (!ids.length) return;
    dirty.current.clear();
    try {
      await api.put(`/exam-attempts/${id}/answers`, { answers: toPayload(ids) });
    } catch {
      ids.forEach((x) => dirty.current.add(x));
    }
  }, [id, toPayload]);
  const saveRef = useRef(save);
  saveRef.current = save;

  const submit = useMutation({
    mutationFn: async () => {
      const ids = Object.keys(local);
      await api.post(`/exam-attempts/${id}/submit`, ids.length ? { answers: toPayload(ids) } : {});
      const view = await api.get<ExamView>(`/exam-attempts/${id}`);
      return view.attempt.result ? api.get<ExamView>(`/exam-attempts/${id}/result`) : view;
    },
    onSuccess: (view) => {
      qc.setQueryData(key, view);
      void qc.invalidateQueries({ queryKey: ['exam-attempts'] });
      void qc.invalidateQueries({ queryKey: ['mock-exam'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setIndex(0);
    },
    onError: (e) => Alert.alert('Submit failed', errorMessage(e)),
  });

  useEffect(() => {
    if (!inProgress) return;
    const t = setInterval(() => void saveRef.current(), 15_000);
    return () => {
      clearInterval(t);
      void saveRef.current(); // flush pending answers when leaving the screen
    };
  }, [inProgress]);

  useEffect(() => {
    if (!inProgress) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [inProgress]);
  const remaining = deadline ? Math.max(0, Math.round((deadline - now) / 1000)) : null;
  const autoSubmitted = useRef(false);
  useEffect(() => {
    if (remaining === 0 && inProgress && !autoSubmitted.current) {
      autoSubmitted.current = true;
      submit.mutate();
    }
  }, [remaining, inProgress, submit]);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const { attempt, sections } = q.data;

  // ------------------------------------------------------------- finished
  if (!inProgress) {
    const r = attempt.result;
    const answerOf = (qid: string) => attempt.answers.find((a) => String(a.question) === qid);
    return (
      <Screen>
        <Stack.Screen options={{ title: attempt.title, gestureEnabled: true }} />
        <H2>{attempt.title}</H2>
        {attempt.resultPending || !r ? (
          <Notice text="Submitted. Results will be published after the exam window closes." />
        ) : (
          <>
            <Row gap={spacing.md} style={{ marginTop: spacing.md }}>
              <Stat label="Score" value={`${r.score ?? 0}/${r.maxScore ?? 0}`} hint={r.passed == null ? undefined : r.passed ? 'Passed ✅' : 'Not passed'} />
              <Stat label="Accuracy" value={`${r.accuracy ?? 0}%`} />
            </Row>
            {q.data.rank ? (
              <Card>
                <Body>
                  🏅 Rank {q.data.rank.position} of {q.data.rank.outOf} · {q.data.rank.percentile} percentile
                </Body>
              </Card>
            ) : null}
            <Card>
              <Body>
                ✅ {r.correct} correct · ❌ {r.incorrect} wrong · ⏭ {r.unattempted} skipped
              </Body>
            </Card>
            {r.sectionScores.length ? (
              <>
                <SectionTitle title="Sections" />
                <Card>
                  {r.sectionScores.map((s) => (
                    <Breakdown key={s.key} b={s} />
                  ))}
                </Card>
              </>
            ) : null}
            {r.topicScores.length ? (
              <>
                <SectionTitle title="Topics" />
                <Card>
                  {r.topicScores.map((s) => (
                    <Breakdown key={s.key} b={s} />
                  ))}
                </Card>
              </>
            ) : null}
            {r.aiSuggestions ? (
              <>
                <SectionTitle title="AI suggestions" />
                <Card>
                  <Markdown text={r.aiSuggestions} />
                </Card>
              </>
            ) : null}
            <SectionTitle title="Review answers" />
            {question ? (
              <Card>
                <QuestionView
                  q={question}
                  index={index}
                  total={questions.length}
                  selected={answerOf(question._id)?.selectedOptionKeys ?? []}
                  review
                  isCorrect={answerOf(question._id)?.isCorrect}
                  marksAwarded={answerOf(question._id)?.marksAwarded}
                />
              </Card>
            ) : null}
            <Row style={{ marginBottom: spacing.md }}>
              <Button title="‹ Previous" variant="ghost" style={{ flex: 1 }} disabled={index === 0} onPress={() => setIndex((i) => i - 1)} />
              <Button title="Next ›" variant="ghost" style={{ flex: 1 }} disabled={index >= questions.length - 1} onPress={() => setIndex((i) => i + 1)} />
            </Row>
            <Card>
              <Palette
                count={questions.length}
                current={index}
                onJump={setIndex}
                state={(i) => {
                  const a = answerOf(questions[i]!._id);
                  return !a || !a.selectedOptionKeys.length ? 'none' : a.isCorrect ? 'correct' : 'wrong';
                }}
              />
            </Card>
          </>
        )}
      </Screen>
    );
  }

  // ------------------------------------------------------------- running
  const cur = question ? (local[question._id] ?? { keys: [], marked: false, visited: true }) : null;
  const answered = questions.filter((x) => (local[x._id]?.keys.length ?? 0) > 0).length;
  const marked = questions.filter((x) => local[x._id]?.marked).length;
  const update = (patch: Partial<{ keys: string[]; marked: boolean }>) => {
    if (!question) return;
    dirty.current.add(question._id);
    setLocal((l) => ({ ...l, [question._id]: { ...(l[question._id] ?? { keys: [], marked: false, visited: true }), ...patch } }));
  };
  const confirmSubmit = () =>
    Alert.alert('Submit exam?', `${answered}/${questions.length} answered${marked ? `, ${marked} marked for review` : ''}. You cannot change answers after submitting.`, [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Submit', style: 'destructive', onPress: () => submit.mutate() },
    ]);

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: attempt.title,
          headerRight: () =>
            remaining != null ? <Text style={{ fontWeight: '700', fontVariant: ['tabular-nums'], color: remaining < 300 ? colors.danger : colors.text }}>⏱ {clock(remaining)}</Text> : null,
        }}
      />
      {sections.length > 1 ? (
        <Row style={{ flexWrap: 'wrap', marginBottom: spacing.md }}>
          {sections.map((s) => (
            <Chip
              key={s._id}
              label={s.name}
              active={question?.section != null && String(question.section) === String(s._id)}
              onPress={() => {
                const first = questions.findIndex((x) => String(x.section) === String(s._id));
                if (first >= 0) setIndex(first);
              }}
            />
          ))}
        </Row>
      ) : null}
      {question && cur ? (
        <Card>
          <QuestionView q={question} index={index} total={questions.length} selected={cur.keys} onChange={(keys) => update({ keys })} />
          <Row style={{ marginTop: spacing.sm }}>
            <Button small variant={cur.marked ? 'secondary' : 'ghost'} title={cur.marked ? '★ Marked for review' : '☆ Mark for review'} onPress={() => update({ marked: !cur.marked })} />
            {cur.keys.length ? <Button small variant="ghost" title="Clear" onPress={() => update({ keys: [] })} /> : null}
          </Row>
        </Card>
      ) : null}
      <Row style={{ marginBottom: spacing.lg }}>
        <Button title="‹ Previous" variant="ghost" style={{ flex: 1 }} disabled={index === 0} onPress={() => setIndex((i) => i - 1)} />
        <Button title="Save & next ›" style={{ flex: 1 }} disabled={index >= questions.length - 1} onPress={() => setIndex((i) => i + 1)} />
      </Row>
      <Card>
        <Row style={{ flexWrap: 'wrap', marginBottom: spacing.sm }}>
          <Badge label={`${answered} answered`} tone="success" />
          <Badge label={`${marked} marked`} tone="warning" />
          <Badge label={`${questions.length - answered} left`} />
        </Row>
        <Palette
          count={questions.length}
          current={index}
          onJump={setIndex}
          state={(i) => {
            const v = local[questions[i]!._id];
            if (v?.marked) return 'marked';
            if (v?.keys.length) return 'answered';
            if (v?.visited) return 'visited';
            return 'none';
          }}
        />
      </Card>
      <View>
        <Button title="Submit exam" variant="danger" onPress={confirmSubmit} loading={submit.isPending} />
      </View>
    </Screen>
  );
}

function Breakdown({ b }: { b: ScoreBreakdown }) {
  const pct = b.maxScore ? (Math.max(0, b.score) / b.maxScore) * 100 : 0;
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <Body style={{ flex: 1 }} numberOfLines={1}>
          {b.label}
        </Body>
        <Muted>
          {b.score}/{b.maxScore}
        </Muted>
      </Row>
      <ProgressBar value={pct} color={pct < 40 ? colors.danger : pct < 70 ? colors.warning : colors.success} />
    </View>
  );
}
