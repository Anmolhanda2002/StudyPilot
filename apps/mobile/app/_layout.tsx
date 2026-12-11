import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { focusManager } from '@tanstack/react-query';
import { ApiError } from '../src/api';
import { AuthProvider, useAuth } from '../src/auth';
import { safeRoute } from '../src/push';
import { colors } from '../src/theme';
import { Loading } from '../src/ui';

// Refetch active queries when the app returns to the foreground.
AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));

function Gate() {
  const { status } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') return;
    const inAuth = segments[0] === '(auth)';
    if (status === 'signedOut' && !inAuth) router.replace('/login');
    else if (status === 'signedIn' && inAuth) router.replace('/');
  }, [status, segments, router]);

  // Open the screen a tapped push notification points to.
  useEffect(() => {
    if (status !== 'signedIn') return;
    const open = (resp: Notifications.NotificationResponse | null) => {
      const route = safeRoute(resp?.notification.request.content.data?.route);
      if (route) router.push(route as never);
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [status, router]);

  if (status === 'loading') return <Loading label="Starting…" />;

  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="courses/[id]" options={{ title: 'Course' }} />
      <Stack.Screen name="materials/[id]" options={{ title: 'Material' }} />
      <Stack.Screen name="tutor/[id]" options={{ title: 'AI Tutor' }} />
      <Stack.Screen name="quizzes/new" options={{ title: 'New quiz' }} />
      <Stack.Screen name="quizzes/[id]" options={{ title: 'Quiz' }} />
      <Stack.Screen name="quiz-attempts/[id]" options={{ title: 'Quiz', gestureEnabled: false }} />
      <Stack.Screen name="exams/[id]" options={{ title: 'Mock exam' }} />
      <Stack.Screen name="exams/attempts/[id]" options={{ title: 'Exam', gestureEnabled: false }} />
      <Stack.Screen name="documents/index" options={{ title: 'My documents' }} />
      <Stack.Screen name="documents/[id]" options={{ title: 'Document' }} />
      <Stack.Screen name="flashcards/index" options={{ title: 'Flashcards' }} />
      <Stack.Screen name="flashcards/review" options={{ title: 'Review' }} />
      <Stack.Screen name="planner" options={{ title: 'Study planner' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="subscription" options={{ title: 'Subscription' }} />
      <Stack.Screen name="settings/profile" options={{ title: 'Edit profile' }} />
      <Stack.Screen name="settings/password" options={{ title: 'Change password' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
          },
        },
      }),
  );
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          <Gate />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
