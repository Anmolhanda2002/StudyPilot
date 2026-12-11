import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { colors, spacing } from '../../src/theme';
import { Body, Button, Card, Empty, ErrorView, Field, Loading, Muted, ProgressBar, Row, Screen, SectionTitle, Stat } from '../../src/ui';

interface Deck {
  deck: string;
  total: number;
  due: number;
  mastered: number;
}

export default function Flashcards() {
  const router = useRouter();
  const qc = useQueryClient();
  const decks = useQuery({ queryKey: ['flashcards', 'decks'], queryFn: () => api.get<Deck[]>('/flashcards/decks') });
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [deck, setDeck] = useState('');
  const [adding, setAdding] = useState(false);

  const create = useMutation({
    mutationFn: () => api.post('/flashcards', { front: front.trim(), back: back.trim(), ...(deck.trim() ? { deck: deck.trim() } : {}) }),
    onSuccess: () => {
      setFront('');
      setBack('');
      void qc.invalidateQueries({ queryKey: ['flashcards'] });
    },
    onError: (e) => Alert.alert('Could not add card', errorMessage(e)),
  });

  const list = decks.data ?? [];
  const totalDue = list.reduce((n, d) => n + d.due, 0);
  const total = list.reduce((n, d) => n + d.total, 0);

  return (
    <Screen keyboard refreshing={decks.isRefetching} onRefresh={() => decks.refetch()}>
      {decks.isLoading ? <Loading /> : null}
      {decks.error ? <ErrorView error={decks.error} onRetry={() => decks.refetch()} /> : null}
      {decks.data ? (
        <>
          <Row gap={spacing.md}>
            <Stat label="Due now" value={totalDue} />
            <Stat label="Total cards" value={total} />
          </Row>
          <Button title={totalDue ? `Review ${totalDue} due cards` : 'Nothing due — practise anyway'} onPress={() => router.push('/flashcards/review')} disabled={!total} />
          <SectionTitle title="Decks" action={adding ? 'Close' : '＋ Add card'} onAction={() => setAdding((a) => !a)} />
          {adding ? (
            <Card>
              <Field label="Front" value={front} onChangeText={setFront} multiline placeholder="Question or term" />
              <Field label="Back" value={back} onChangeText={setBack} multiline placeholder="Answer or definition" />
              <Field label="Deck (optional)" value={deck} onChangeText={setDeck} placeholder="General" />
              <Button title="Add card" onPress={() => create.mutate()} loading={create.isPending} disabled={!front.trim() || !back.trim()} />
            </Card>
          ) : null}
          {list.length === 0 ? <Empty icon="🃏" title="No flashcards yet" message="Generate them from a document, or add your own." /> : null}
          {list.map((d) => (
            <Card key={d.deck} onPress={() => router.push({ pathname: '/flashcards/review', params: { deck: d.deck } })}>
              <Row style={{ justifyContent: 'space-between', marginBottom: spacing.sm }}>
                <Body style={{ fontWeight: '600', flex: 1 }}>{d.deck}</Body>
                {d.due ? <Text style={{ color: colors.primary, fontWeight: '700' }}>{d.due} due</Text> : <Muted>Up to date</Muted>}
              </Row>
              <ProgressBar value={d.total ? (d.mastered / d.total) * 100 : 0} color={colors.success} />
              <Muted style={{ marginTop: 4 }}>
                {d.mastered}/{d.total} mastered
              </Muted>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
