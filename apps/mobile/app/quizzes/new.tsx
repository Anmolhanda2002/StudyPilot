import type { Difficulty, Quiz, QuestionBank, StudyDocument } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { api, ApiError, errorMessage } from '../../src/api';
import { spacing } from '../../src/theme';
import { Button, Chip, ChipGroup, Field, Label, Muted, Notice, Row, Screen } from '../../src/ui';

type Source = 'topic' | 'document' | 'question_bank' | 'pyq';

export default function NewQuiz() {
  const params = useLocalSearchParams<{ topic?: string; document?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [source, setSource] = useState<Source>(params.document ? 'document' : 'topic');
  const [topic, setTopic] = useState(params.topic ?? '');
  const [documentId, setDocumentId] = useState<string | null>(params.document ?? null);
  const [bank, setBank] = useState<string | null>(null);
  const [count, setCount] = useState('10');
  const [difficulty, setDifficulty] = useState<Difficulty | 'mixed'>('medium');
  const [language, setLanguage] = useState<'en' | 'hi' | 'pa'>('en');
  const [timed, setTimed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const docs = useQuery({
    queryKey: ['documents', 'completed'],
    queryFn: () => api.list<StudyDocument>('/documents', { status: 'completed', limit: 50 }),
    enabled: source === 'document',
  });
  const banks = useQuery({
    queryKey: ['question-banks'],
    queryFn: () => api.list<QuestionBank>('/question-banks', { limit: 50 }),
    enabled: source === 'question_bank',
  });

  const create = useMutation({
    mutationFn: () => {
      const n = Math.max(1, Math.min(50, Number.parseInt(count, 10) || 10));
      const src: Record<string, string> = { type: source };
      if (source === 'topic') src.topic = topic.trim();
      if (source === 'document' && documentId) src.document = documentId;
      if (source === 'question_bank' && bank) src.bank = bank;
      return api.post<Quiz>('/quizzes', {
        source: src,
        numQuestions: n,
        difficulty,
        language,
        timeLimitMinutes: timed ? Math.max(1, Math.round(n * 1.5)) : null,
      });
    },
    onSuccess: (quiz) => {
      void qc.invalidateQueries({ queryKey: ['quizzes'] });
      router.replace(`/quizzes/${quiz._id}`);
    },
    onError: (e) => setError(e instanceof ApiError && e.code === 'VALIDATION_ERROR' ? Object.values(e.fieldErrors).join('\n') || e.message : errorMessage(e)),
  });

  const canSubmit =
    (source === 'topic' && topic.trim().length >= 2) || (source === 'document' && !!documentId) || (source === 'question_bank' && !!bank) || source === 'pyq';

  return (
    <Screen keyboard>
      {error ? <Notice tone="danger" text={error} /> : null}
      <Label>Source</Label>
      <ChipGroup
        options={[
          { value: 'topic', label: 'Topic' },
          { value: 'document', label: 'My document' },
          { value: 'question_bank', label: 'Question bank' },
          { value: 'pyq', label: 'Previous years' },
        ]}
        value={source}
        onChange={setSource}
      />
      {source === 'topic' ? <Field label="Topic" value={topic} onChangeText={setTopic} placeholder="e.g. Newton's laws of motion" /> : null}
      {source === 'document' ? (
        <>
          <Label>Document</Label>
          {docs.isLoading ? <Muted>Loading documents…</Muted> : null}
          {docs.data?.items.length === 0 ? <Muted style={{ marginBottom: spacing.md }}>No processed documents yet. Upload one first.</Muted> : null}
          <Row style={{ flexWrap: 'wrap', marginBottom: spacing.md }}>
            {docs.data?.items.map((d) => (
              <Chip key={d._id} label={d.title} active={documentId === d._id} onPress={() => setDocumentId(d._id)} />
            ))}
          </Row>
        </>
      ) : null}
      {source === 'question_bank' ? (
        <>
          <Label>Question bank</Label>
          {banks.data?.items.length === 0 ? <Muted style={{ marginBottom: spacing.md }}>No question banks are available to you.</Muted> : null}
          <Row style={{ flexWrap: 'wrap', marginBottom: spacing.md }}>
            {banks.data?.items.map((b) => (
              <Chip key={b._id} label={`${b.name} (${b.questionCount})`} active={bank === b._id} onPress={() => setBank(b._id)} />
            ))}
          </Row>
        </>
      ) : null}
      {source === 'pyq' ? <Muted style={{ marginBottom: spacing.md }}>Questions are drawn from previous-year papers in the question bank.</Muted> : null}

      <Field label="Number of questions (1–50)" value={count} onChangeText={setCount} keyboardType="number-pad" />
      <Label>Difficulty</Label>
      <ChipGroup
        options={[
          { value: 'easy', label: 'Easy' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard' },
          { value: 'mixed', label: 'Mixed' },
        ]}
        value={difficulty}
        onChange={setDifficulty}
      />
      <Label>Language</Label>
      <ChipGroup
        options={[
          { value: 'en', label: 'English' },
          { value: 'hi', label: 'हिन्दी' },
          { value: 'pa', label: 'ਪੰਜਾਬੀ' },
        ]}
        value={language}
        onChange={setLanguage}
      />
      <Row style={{ marginBottom: spacing.lg }}>
        <Chip label={timed ? '⏱️ Timed (1.5 min/question)' : 'Untimed'} active={timed} onPress={() => setTimed((t) => !t)} />
      </Row>
      <Button title={source === 'topic' || source === 'document' ? 'Generate with AI' : 'Create quiz'} onPress={() => create.mutate()} loading={create.isPending} disabled={!canSubmit} />
      {source === 'topic' || source === 'document' ? (
        <Muted style={{ marginTop: spacing.sm, textAlign: 'center' }}>AI quizzes take a few seconds; you'll be notified when ready.</Muted>
      ) : null}
    </Screen>
  );
}
