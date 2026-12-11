import type { ChatMessage, Conversation } from '@asp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, errorMessage } from '../../src/api';
import { Markdown } from '../../src/markdown';
import { colors, font, radius, spacing } from '../../src/theme';
import { Empty, ErrorView, Loading, Muted, Row } from '../../src/ui';

interface ConversationView {
  conversation: Omit<Conversation, 'documents'> & { documents: ({ _id: string; title: string } | string)[] };
  messages: ChatMessage[];
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const key = ['conversation', id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<ConversationView>(`/tutor/conversations/${id}`, { limit: 100 }) });

  const send = useMutation({
    // React Native's fetch cannot read a streaming body, so request a JSON answer.
    mutationFn: (content: string) =>
      api.post<{ userMessage: ChatMessage; assistant: ChatMessage }>(`/tutor/conversations/${id}/messages`, { content, stream: false }),
    onMutate: (content) => setPending(content),
    onSuccess: (res) => {
      qc.setQueryData<ConversationView>(key, (old) => (old ? { ...old, messages: [...old.messages, res.userMessage, res.assistant] } : old));
      void qc.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (e, content) => {
      setDraft(content);
      Alert.alert('Message not sent', errorMessage(e));
    },
    onSettled: () => setPending(null),
  });

  const regenerate = useMutation({
    mutationFn: (messageId: string) => api.post<ChatMessage>(`/tutor/messages/${messageId}/regenerate`, { stream: false }),
    onSuccess: (msg, oldId) =>
      qc.setQueryData<ConversationView>(key, (old) => (old ? { ...old, messages: old.messages.map((m) => (m._id === oldId ? msg : m)) } : old)),
    onError: (e) => Alert.alert('Could not regenerate', errorMessage(e)),
  });

  const feedback = useMutation({
    mutationFn: ({ messageId, value }: { messageId: string; value: 'up' | 'down' | null }) =>
      api.post(`/tutor/messages/${messageId}/feedback`, { feedback: value }),
    onSuccess: (_r, v) =>
      qc.setQueryData<ConversationView>(key, (old) =>
        old ? { ...old, messages: old.messages.map((m) => (m._id === v.messageId ? { ...m, feedback: v.value } : m)) } : old,
      ),
  });

  const submit = () => {
    const content = draft.trim();
    if (!content || send.isPending) return;
    setDraft('');
    send.mutate(content);
  };

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const { conversation, messages } = q.data;
  const shown: ChatMessage[] = pending
    ? [...messages, { _id: 'pending', role: 'user', content: pending, citations: [], conversation: id, status: 'complete', replyTo: null, feedback: null, createdAt: '' }]
    : messages;
  const docTitles = conversation.documents.map((d) => (typeof d === 'string' ? null : d.title)).filter(Boolean);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <Stack.Screen options={{ title: conversation.title }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
        {docTitles.length ? (
          <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.primarySoft }}>
            <Text style={{ color: colors.primaryDark, fontSize: font.xs }} numberOfLines={2}>
              📄 Answers use: {docTitles.join(', ')}
            </Text>
          </View>
        ) : null}
        <FlatList
          ref={listRef}
          data={shown}
          keyExtractor={(m) => m._id}
          contentContainerStyle={{ padding: spacing.lg, flexGrow: 1 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={<Empty icon="🤖" title="Ask your first question" message="Explanations, examples, step-by-step solutions — in English, Hindi or Punjabi." />}
          ListFooterComponent={
            send.isPending ? (
              <Row style={{ marginTop: spacing.sm }}>
                <ActivityIndicator color={colors.primary} />
                <Muted>Thinking…</Muted>
              </Row>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            const mine = item.role === 'user';
            const isLast = index === shown.length - 1;
            return (
              <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginBottom: spacing.md }}>
                <View
                  style={{
                    maxWidth: '88%',
                    backgroundColor: mine ? colors.primary : colors.card,
                    borderRadius: radius.lg,
                    padding: spacing.md,
                    borderWidth: mine ? 0 : 1,
                    borderColor: colors.border,
                  }}
                >
                  {mine ? <Text style={{ color: colors.white, fontSize: font.md, lineHeight: 22 }}>{item.content}</Text> : <Markdown text={item.content} />}
                  {!mine && item.groundingStatus === 'not_found' ? (
                    <Text style={{ color: colors.warning, fontSize: font.xs, marginTop: spacing.xs }}>Not found in your documents — general knowledge answer.</Text>
                  ) : null}
                  {!mine && item.citations?.length ? (
                    <View style={{ marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm }}>
                      {item.citations.map((c, i) => (
                        <Pressable key={`${c.chunkId}-${i}`} onPress={() => router.push(`/documents/${String(c.document)}`)}>
                          <Text style={{ fontSize: font.xs, color: colors.primaryDark, marginBottom: 2 }} numberOfLines={2}>
                            [{i + 1}] {c.documentTitle ?? 'Document'}
                            {c.page ? `, p. ${c.page}` : ''}
                            {c.excerpt ? ` — “${c.excerpt.slice(0, 80)}…”` : ''}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
                {!mine && item._id !== 'pending' ? (
                  <Row style={{ marginTop: 4, gap: spacing.md }}>
                    <Pressable hitSlop={8} onPress={() => feedback.mutate({ messageId: item._id, value: item.feedback === 'up' ? null : 'up' })}>
                      <Text style={{ opacity: item.feedback === 'up' ? 1 : 0.4 }}>👍</Text>
                    </Pressable>
                    <Pressable hitSlop={8} onPress={() => feedback.mutate({ messageId: item._id, value: item.feedback === 'down' ? null : 'down' })}>
                      <Text style={{ opacity: item.feedback === 'down' ? 1 : 0.4 }}>👎</Text>
                    </Pressable>
                    {isLast ? (
                      <Pressable hitSlop={8} disabled={regenerate.isPending} onPress={() => regenerate.mutate(item._id)}>
                        <Text style={{ color: colors.primary, fontSize: font.xs }}>{regenerate.isPending ? 'Regenerating…' : '↻ Regenerate'}</Text>
                      </Pressable>
                    ) : null}
                  </Row>
                ) : null}
              </View>
            );
          }}
        />
        <Row style={{ padding: spacing.md, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border, alignItems: 'flex-end' }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask a question…"
            placeholderTextColor={colors.muted}
            multiline
            maxLength={8000}
            style={{
              flex: 1,
              maxHeight: 120,
              backgroundColor: colors.bg,
              borderRadius: radius.md,
              paddingHorizontal: spacing.md,
              paddingVertical: 10,
              fontSize: font.md,
              color: colors.text,
            }}
          />
          <Pressable
            onPress={submit}
            disabled={!draft.trim() || send.isPending}
            style={{
              backgroundColor: draft.trim() && !send.isPending ? colors.primary : colors.border,
              borderRadius: radius.pill,
              width: 44,
              height: 44,
              alignItems: 'center',
              justifyContent: 'center',
            }}
            accessibilityLabel="Send"
          >
            <Text style={{ color: colors.white, fontSize: 18 }}>➤</Text>
          </Pressable>
        </Row>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
