import type { Chapter, StudyMaterial, Subject } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from '../../src/api';
import { minutes } from '../../src/format';
import { colors, spacing } from '../../src/theme';
import { Body, Card, Empty, ErrorView, H2, Loading, Muted, ProgressBar, Row, Screen } from '../../src/ui';

type Mat = StudyMaterial & { completed: boolean; bookmarked: boolean };
type Ch = Chapter & { completed: boolean; materials: Mat[] };
interface Curriculum {
  course: { _id: string; title: string };
  subjects: (Subject & { chapters: Ch[] })[];
  progress: { progressPercent: number; completedChapters: number; totalChapters: number; studyMinutes: number };
}

const materialIcon: Record<StudyMaterial['type'], string> = { note: '📝', document: '📄', video: '🎬', link: '🔗' };

export default function CourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const q = useQuery({ queryKey: ['curriculum', id], queryFn: () => api.get<Curriculum>(`/courses/${id}/curriculum`) });

  const toggleChapter = useMutation({
    mutationFn: (c: Ch) => (c.completed ? api.delete(`/chapters/${c._id}/complete`) : api.post(`/chapters/${c._id}/complete`)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['curriculum', id] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const { course, subjects, progress } = q.data;

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: course.title }} />
      <H2>{course.title}</H2>
      <Card style={{ marginTop: spacing.md }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: spacing.sm }}>
          <Body style={{ fontWeight: '600' }}>{Math.round(progress.progressPercent)}% complete</Body>
          <Muted>
            {progress.completedChapters}/{progress.totalChapters} chapters
          </Muted>
        </Row>
        <ProgressBar value={progress.progressPercent} />
        {progress.studyMinutes ? <Muted style={{ marginTop: spacing.sm }}>Studied {minutes(progress.studyMinutes)}</Muted> : null}
      </Card>

      {subjects.length === 0 ? <Empty icon="🗂️" title="No content yet" message="This course has no published chapters." /> : null}
      {subjects.map((s) => (
        <View key={s._id} style={{ marginBottom: spacing.md }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', marginVertical: spacing.sm }}>{s.name}</Text>
          {s.chapters.map((c) => {
            const expanded = open[c._id] ?? false;
            return (
              <Card key={c._id} style={{ padding: 0, overflow: 'hidden' }}>
                <Pressable onPress={() => setOpen((o) => ({ ...o, [c._id]: !expanded }))} style={{ padding: spacing.lg }}>
                  <Row>
                    <Pressable
                      hitSlop={10}
                      onPress={() => toggleChapter.mutate(c)}
                      accessibilityLabel={c.completed ? 'Mark chapter incomplete' : 'Mark chapter complete'}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        borderWidth: 2,
                        borderColor: c.completed ? colors.success : colors.border,
                        backgroundColor: c.completed ? colors.success : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {c.completed ? <Text style={{ color: colors.white, fontSize: 13 }}>✓</Text> : null}
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <Body style={{ fontWeight: '600' }}>{c.title}</Body>
                      <Muted>
                        {c.materials.length} item{c.materials.length === 1 ? '' : 's'} · {minutes(c.estimatedMinutes)}
                      </Muted>
                    </View>
                    <Text style={{ color: colors.muted }}>{expanded ? '▾' : '▸'}</Text>
                  </Row>
                </Pressable>
                {expanded
                  ? c.materials.map((m) => (
                      <Pressable
                        key={m._id}
                        onPress={() => router.push(`/materials/${m._id}`)}
                        style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }}
                      >
                        <Text>{materialIcon[m.type]}</Text>
                        <Body style={{ flex: 1 }} numberOfLines={2}>
                          {m.title}
                        </Body>
                        <Text>{m.bookmarked ? '🔖' : ''}{m.completed ? '✅' : ''}</Text>
                      </Pressable>
                    ))
                  : null}
                {expanded && c.materials.length === 0 ? <Muted style={{ padding: spacing.lg, paddingTop: 0 }}>No materials in this chapter.</Muted> : null}
              </Card>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}
