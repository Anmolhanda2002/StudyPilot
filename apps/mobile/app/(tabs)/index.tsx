import type { StudentDashboard, StudySession } from '@asp/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { api } from '../../src/api';
import { minutes, refId, refTitle } from '../../src/format';
import { colors, spacing } from '../../src/theme';
import { VerifyEmailCard } from '../../src/verify-email';
import { Badge, Body, Card, Empty, ErrorView, H2, Loading, Muted, ProgressBar, Row, Screen, SectionTitle, Stat } from '../../src/ui';

type Dash = Omit<StudentDashboard, 'weakTopics' | 'continueLearning' | 'upcomingExams'> & {
  weakTopics: { topic: string; mastery: number; attempted: number }[];
  continueLearning: { _id: string; course: unknown; lastChapter: unknown; progressPercent: number }[];
  upcomingExams: { examination: string; name: string; label?: string; date: string; daysLeft: number }[];
};

const sessionIcon: Record<StudySession['type'], string> = { study: '📘', revision: '🔁', practice_test: '📝', break: '☕' };

export default function Home() {
  const router = useRouter();
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dash>('/dashboard') });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const goalPct = d.stats.dailyGoalMinutes ? (d.stats.todayCompletedMinutes / d.stats.dailyGoalMinutes) * 100 : 0;

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <H2>Hi {d.user.name.split(' ')[0] || 'there'} 👋</H2>
      <Muted style={{ marginBottom: spacing.lg }}>Here is your plan for today.</Muted>
      <VerifyEmailCard />

      <Row gap={spacing.md}>
        <Stat label="Streak" value={`🔥 ${d.stats.currentStreak}`} hint={`Best ${d.stats.longestStreak} days`} />
        <Stat label="Accuracy" value={d.stats.averageAccuracy == null ? '—' : `${d.stats.averageAccuracy}%`} hint="Recent quizzes" />
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between', marginBottom: spacing.sm }}>
          <Body style={{ fontWeight: '600' }}>Today's goal</Body>
          <Muted>
            {minutes(d.stats.todayCompletedMinutes)} / {minutes(d.stats.dailyGoalMinutes)}
          </Muted>
        </Row>
        <ProgressBar value={goalPct} color={goalPct >= 100 ? colors.success : colors.primary} />
      </Card>

      <Card onPress={() => router.push('/flashcards/review')}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <Body style={{ fontWeight: '600' }}>🃏 Flashcards due</Body>
            <Muted>{d.stats.dueFlashcards ? 'A quick review keeps them fresh' : 'All caught up'}</Muted>
          </View>
          <Text style={{ fontSize: 26, fontWeight: '700', color: colors.primary }}>{d.stats.dueFlashcards}</Text>
        </Row>
      </Card>

      <SectionTitle title="Today's sessions" action="Planner" onAction={() => router.push('/planner')} />
      {d.todaySessions.length === 0 ? (
        <Card>
          <Muted>No sessions planned today. Create a study plan on the web or add one in the planner.</Muted>
        </Card>
      ) : (
        d.todaySessions.map((s) => (
          <Card key={s._id} onPress={() => router.push('/planner')} style={{ padding: spacing.md }}>
            <Row>
              <Text style={{ fontSize: 22 }}>{sessionIcon[s.type]}</Text>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: '600' }} numberOfLines={1}>
                  {s.title}
                </Body>
                <Muted>
                  {s.startTime ? `${s.startTime} · ` : ''}
                  {minutes(s.durationMinutes)}
                </Muted>
              </View>
              <Badge label={s.status} tone={s.status === 'completed' ? 'success' : s.status === 'skipped' ? 'warning' : 'neutral'} />
            </Row>
          </Card>
        ))
      )}

      {d.continueLearning.length ? (
        <>
          <SectionTitle title="Continue learning" />
          {d.continueLearning.map((c) => (
            <Card key={c._id} onPress={() => router.push(`/courses/${refId(c.course)}`)}>
              <Body style={{ fontWeight: '600' }}>{refTitle(c.course) ?? 'Course'}</Body>
              {refTitle(c.lastChapter) ? <Muted>Last: {refTitle(c.lastChapter)}</Muted> : null}
              <View style={{ marginTop: spacing.sm }}>
                <ProgressBar value={c.progressPercent} />
              </View>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle title="Weak topics" />
      {d.weakTopics.length === 0 ? (
        <Card>
          <Muted>Attempt a few quizzes and your weakest topics will show up here.</Muted>
        </Card>
      ) : (
        <Card>
          {d.weakTopics.map((t) => (
            <View key={t.topic} style={{ marginBottom: spacing.md }}>
              <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <Body numberOfLines={1} style={{ flex: 1 }}>
                  {t.topic}
                </Body>
                <Muted>{t.mastery}%</Muted>
              </Row>
              <ProgressBar value={t.mastery} color={t.mastery < 40 ? colors.danger : t.mastery < 70 ? colors.warning : colors.success} />
            </View>
          ))}
          <Muted>Tip: create a topic quiz from the Practice tab.</Muted>
        </Card>
      )}

      {d.upcomingExams.length ? (
        <>
          <SectionTitle title="Upcoming exams" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {d.upcomingExams.map((e) => (
              <Card key={`${e.examination}-${e.date}`} style={{ marginRight: spacing.md, width: 180 }}>
                <Body style={{ fontWeight: '600' }}>{e.name}</Body>
                {e.label ? <Muted>{e.label}</Muted> : null}
                <Text style={{ fontSize: 24, fontWeight: '700', color: colors.primary, marginTop: spacing.sm }}>{e.daysLeft}d</Text>
              </Card>
            ))}
          </ScrollView>
        </>
      ) : null}

      {d.recommendedCourses.length ? (
        <>
          <SectionTitle title="Recommended courses" action="All" onAction={() => router.push('/study')} />
          {d.recommendedCourses.slice(0, 3).map((c) => (
            <Card key={c._id} onPress={() => router.push(`/courses/${c._id}`)}>
              <Body style={{ fontWeight: '600' }}>{c.title}</Body>
              <Muted>{c.level}</Muted>
            </Card>
          ))}
        </>
      ) : !d.continueLearning.length ? (
        <Empty icon="🎯" title="Let's get started" message="Browse courses or upload your notes to study with the AI tutor." action="Browse courses" onAction={() => router.push('/study')} />
      ) : null}
    </Screen>
  );
}
