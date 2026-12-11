import type { StudyPlan, StudySession } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api, errorMessage } from '../src/api';
import { formatDate, localDateKey, minutes } from '../src/format';
import { colors, spacing } from '../src/theme';
import { Badge, Body, Button, Card, Chip, ChipGroup, Empty, ErrorView, Loading, Muted, Row, Screen, SectionTitle } from '../src/ui';

const icon: Record<StudySession['type'], string> = { study: '📘', revision: '🔁', practice_test: '📝', break: '☕' };
const DAY = 86_400_000;

/** Sessions are stored as calendar dates (UTC midnight), so compare by YYYY-MM-DD. */
const dayKey = (iso: string) => iso.slice(0, 10);

export default function Planner() {
  const qc = useQueryClient();
  const [range, setRange] = useState<'week' | 'month'>('week');
  const [moving, setMoving] = useState<string | null>(null);
  const today = localDateKey();
  const to = localDateKey(new Date(Date.now() + (range === 'week' ? 6 : 29) * DAY));
  const from = localDateKey(new Date(Date.now() - 7 * DAY));

  const sessions = useQuery({ queryKey: ['study-sessions', from, to], queryFn: () => api.get<StudySession[]>('/study-sessions', { from, to }) });
  const plans = useQuery({ queryKey: ['study-plans'], queryFn: () => api.list<StudyPlan>('/study-plans', { status: 'active', limit: 10 }) });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['study-sessions'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/study-sessions/${id}`, body),
    onSuccess: invalidate,
    onError: (e) => Alert.alert('Could not update session', errorMessage(e)),
  });
  const reschedule = useMutation({
    mutationFn: ({ id, date }: { id: string; date: string }) => api.post(`/study-sessions/${id}/reschedule`, { date }),
    onSuccess: () => {
      setMoving(null);
      invalidate();
    },
    onError: (e) => Alert.alert('Could not reschedule', errorMessage(e)),
  });
  const rebalance = useMutation({
    mutationFn: (planId: string) => api.post<{ moved?: number }>(`/study-plans/${planId}/rebalance`),
    onSuccess: () => {
      invalidate();
      Alert.alert('Plan rebalanced', 'Missed sessions were spread over the coming days.');
    },
    onError: (e) => Alert.alert('Could not rebalance', errorMessage(e)),
  });

  const refetch = () => {
    void sessions.refetch();
    void plans.refetch();
  };

  if (sessions.isLoading) return <Loading />;
  if (sessions.error) return <ErrorView error={sessions.error} onRetry={refetch} />;
  const all = sessions.data ?? [];
  const missed = all.filter((s) => s.status === 'planned' && dayKey(s.date) < today);
  const upcoming = all.filter((s) => dayKey(s.date) >= today);
  const byDay = new Map<string, StudySession[]>();
  for (const s of upcoming) byDay.set(dayKey(s.date), [...(byDay.get(dayKey(s.date)) ?? []), s]);
  const nextDays = Array.from({ length: 7 }, (_, i) => localDateKey(new Date(Date.now() + (i + 1) * DAY)));

  return (
    <Screen refreshing={sessions.isRefetching} onRefresh={refetch}>
      <ChipGroup
        options={[
          { value: 'week', label: 'Next 7 days' },
          { value: 'month', label: 'Next 30 days' },
        ]}
        value={range}
        onChange={setRange}
      />

      {missed.length ? (
        <Card style={{ backgroundColor: colors.warningSoft, borderColor: colors.warningSoft }}>
          <Body style={{ fontWeight: '600' }}>⚠️ {missed.length} missed session{missed.length === 1 ? '' : 's'}</Body>
          <Muted style={{ marginBottom: spacing.sm }}>Rebalance to spread them across the coming days.</Muted>
          {plans.data?.items.map((p) => (
            <Button key={p._id} small variant="secondary" title={`Rebalance "${p.title}"`} loading={rebalance.isPending} onPress={() => rebalance.mutate(p._id)} style={{ marginTop: spacing.xs }} />
          ))}
        </Card>
      ) : null}

      {upcoming.length === 0 ? (
        <Empty icon="🗓️" title="Nothing scheduled" message="Generate a personalised study plan from the web app; sessions will appear here." />
      ) : null}

      {[...byDay.entries()].map(([day, list]) => (
        <View key={day}>
          <SectionTitle title={day === today ? 'Today' : formatDate(`${day}T12:00:00`, { weekday: 'long', day: 'numeric', month: 'short' })} />
          {list.map((s) => (
            <Card key={s._id} style={{ padding: spacing.md }}>
              <Row style={{ alignItems: 'flex-start' }}>
                <Text style={{ fontSize: 22 }}>{icon[s.type]}</Text>
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: '600', textDecorationLine: s.status === 'completed' ? 'line-through' : 'none' }}>{s.title}</Body>
                  <Muted>
                    {s.startTime ? `${s.startTime} · ` : ''}
                    {minutes(s.durationMinutes)}
                    {s.topic ? ` · ${s.topic}` : ''}
                  </Muted>
                </View>
                {s.status !== 'planned' ? <Badge label={s.status} tone={s.status === 'completed' ? 'success' : 'warning'} /> : null}
              </Row>
              {s.status === 'planned' ? (
                <Row style={{ marginTop: spacing.sm, flexWrap: 'wrap' }}>
                  <Button small title="✓ Done" onPress={() => update.mutate({ id: s._id, body: { status: 'completed', actualMinutes: s.durationMinutes } })} />
                  <Button small variant="ghost" title="Skip" onPress={() => update.mutate({ id: s._id, body: { status: 'skipped' } })} />
                  <Button small variant="ghost" title="Move" onPress={() => setMoving(moving === s._id ? null : s._id)} />
                </Row>
              ) : s.status === 'completed' || s.status === 'skipped' ? (
                <Row style={{ marginTop: spacing.sm }}>
                  <Button small variant="ghost" title="Undo" onPress={() => update.mutate({ id: s._id, body: { status: 'planned' } })} />
                </Row>
              ) : null}
              {moving === s._id ? (
                <View style={{ marginTop: spacing.sm }}>
                  <Muted style={{ marginBottom: spacing.xs }}>Move to:</Muted>
                  <Row style={{ flexWrap: 'wrap' }}>
                    {nextDays.map((d) => (
                      <Chip key={d} label={formatDate(`${d}T12:00:00`, { weekday: 'short', day: 'numeric' })} onPress={() => reschedule.mutate({ id: s._id, date: d })} />
                    ))}
                  </Row>
                </View>
              ) : null}
            </Card>
          ))}
        </View>
      ))}
    </Screen>
  );
}
