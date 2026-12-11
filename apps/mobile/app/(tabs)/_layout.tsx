import { useQuery } from '@tanstack/react-query';
import { Tabs, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { api } from '../../src/api';
import { colors } from '../../src/theme';

const icon = (glyph: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{glyph}</Text>;
  };

function Bell() {
  const router = useRouter();
  const { data } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: async () => (await api.list('/notifications', { unread: true, limit: 1 })).pagination.total,
    refetchInterval: 60_000,
  });
  return (
    <Pressable onPress={() => router.push('/notifications')} hitSlop={10} style={{ marginRight: 16 }} accessibilityLabel="Notifications">
      <Text style={{ fontSize: 20 }}>🔔</Text>
      {data ? (
        <View style={{ position: 'absolute', top: -4, right: -8, backgroundColor: colors.danger, borderRadius: 9, minWidth: 18, paddingHorizontal: 4 }}>
          <Text style={{ color: colors.white, fontSize: 11, fontWeight: '700', textAlign: 'center' }}>{data > 99 ? '99+' : data}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        headerTitleStyle: { color: colors.text },
        headerRight: () => <Bell />,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="study" options={{ title: 'Study', tabBarIcon: icon('📖') }} />
      <Tabs.Screen name="tutor" options={{ title: 'Tutor', tabBarIcon: icon('💬') }} />
      <Tabs.Screen name="practice" options={{ title: 'Practice', tabBarIcon: icon('📝') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('👤') }} />
    </Tabs>
  );
}
