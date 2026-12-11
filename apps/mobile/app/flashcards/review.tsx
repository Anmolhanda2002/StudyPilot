import type { Flashcard, FlashcardRating } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api, errorMessage } from '../../src/api';
import { Markdown } from '../../src/markdown';
import { colors, font, radius, spacing } from '../../src/theme';
import { Button, Empty, ErrorView, Loading, Muted, ProgressBar, Row, Screen } from '../../src/ui';

const RATINGS: { value: FlashcardRating; label: string; variant: 'danger' | 'secondary' | 'primary' }[] = [
  { value: 'difficult', label: 'Hard', variant: 'danger' },
  { value: 'medium', label: 'Good', variant: 'secondary' },
  { value: 'easy', label: 'Easy', variant: 'primary' },
];

export default function Review() {
  const { deck } = useLocalSearchParams<{ deck?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['flashcards', 'review', deck ?? null],
    queryFn: () => api.get<{ cards: Flashcard[]; totalDue: number }>('/flashcards/review', { deck, limit: 30 }),
    staleTime: Infinity,
  });
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const shownAt = useRef(Date.now());

  const rate = useMutation({
    mutationFn: ({ card, rating }: { card: Flashcard; rating: FlashcardRating }) =>
      api.post(`/flashcards/${card._id}/review`, { rating, responseTimeMs: Math.min(Date.now() - shownAt.current, 3_600_000) }),
    onSuccess: () => {
      setReviewed((n) => n + 1);
      setFlipped(false);
      setPos((p) => p + 1);
      shownAt.current = Date.now();
    },
    onError: (e) => Alert.alert('Could not save review', errorMessage(e)),
  });

  const finished = !!q.data && pos >= q.data.cards.length;
  useEffect(() => {
    if (!finished) return;
    void qc.invalidateQueries({ queryKey: ['flashcards', 'decks'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  }, [finished, qc]);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const cards = q.data.cards;
  const card = cards[pos];

  if (!card) {
    return (
      <Screen>
        <Stack.Screen options={{ title: deck ?? 'Review' }} />
        <Empty
          icon={reviewed ? '🎉' : '✅'}
          title={reviewed ? `Session complete — ${reviewed} cards reviewed` : 'Nothing due right now'}
          message={reviewed ? 'Great work. Cards come back when they are due.' : 'Come back later, or add more cards.'}
          action="Done"
          onAction={() => router.back()}
        />
        {reviewed && q.data.totalDue > cards.length ? (
          <Button
            title="Load more due cards"
            variant="secondary"
            onPress={() => {
              setPos(0);
              setReviewed(0);
              void q.refetch();
            }}
          />
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <Stack.Screen options={{ title: deck ?? 'Review' }} />
      <Row style={{ justifyContent: 'space-between', marginBottom: spacing.sm }}>
        <Muted>{card.deck}</Muted>
        <Muted>
          {pos + 1} / {cards.length}
        </Muted>
      </Row>
      <ProgressBar value={(pos / cards.length) * 100} />
      <Pressable
        onPress={() => setFlipped((f) => !f)}
        accessibilityHint="Tap to flip"
        style={{
          flex: 1,
          marginVertical: spacing.lg,
          backgroundColor: flipped ? colors.primarySoft : colors.card,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: flipped ? colors.primary : colors.border,
          padding: spacing.xl,
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: font.xs, color: colors.muted, textAlign: 'center', marginBottom: spacing.md }}>{flipped ? 'ANSWER' : 'QUESTION'}</Text>
        <View>
          {flipped ? (
            <>
              <Markdown text={card.back} />
              {card.explanation ? (
                <View style={{ marginTop: spacing.md }}>
                  <Muted>{card.explanation}</Muted>
                </View>
              ) : null}
            </>
          ) : (
            <Text style={{ fontSize: font.xl, color: colors.text, textAlign: 'center', fontWeight: '600' }}>{card.front}</Text>
          )}
        </View>
        {!flipped ? <Muted style={{ textAlign: 'center', marginTop: spacing.xl }}>Tap to reveal</Muted> : null}
      </Pressable>
      {flipped ? (
        <Row>
          {RATINGS.map((r) => (
            <Button
              key={r.value}
              title={r.label}
              variant={r.variant}
              style={{ flex: 1 }}
              disabled={rate.isPending}
              onPress={() => rate.mutate({ card, rating: r.value })}
            />
          ))}
        </Row>
      ) : (
        <Button title="Show answer" onPress={() => setFlipped(true)} />
      )}
    </Screen>
  );
}
