import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { API_URL } from '../../src/api';
import { useAuth } from '../../src/auth';
import { registerForPush } from '../../src/push';
import { colors, spacing } from '../../src/theme';
import { Badge, Body, Button, Card, H2, ListItem, Muted, Screen } from '../../src/ui';

export default function Profile() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const enablePush = async () => {
    const r = await registerForPush();
    Alert.alert(r.ok ? 'Push notifications enabled' : 'Push notifications unavailable', r.ok ? 'You will get reminders and results on this device.' : r.reason);
  };

  return (
    <Screen padded={false}>
      <View style={{ padding: spacing.lg, alignItems: 'center' }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 28, fontWeight: '700', color: colors.primaryDark }}>{user.name.slice(0, 1).toUpperCase()}</Text>
        </View>
        <H2 style={{ marginTop: spacing.sm }}>{user.name}</H2>
        <Muted>{user.email}</Muted>
        <View style={{ marginTop: spacing.xs }}>
          <Badge label={user.role.replace('_', ' ')} tone="primary" />
        </View>
      </View>
      <Card style={{ marginHorizontal: spacing.lg, padding: 0, overflow: 'hidden' }}>
        <ListItem title="📄 My documents" onPress={() => router.push('/documents')} />
        <ListItem title="🃏 Flashcards" onPress={() => router.push('/flashcards')} />
        <ListItem title="🗓️ Study planner" onPress={() => router.push('/planner')} />
        <ListItem title="🔔 Notifications" onPress={() => router.push('/notifications')} />
        <ListItem title="⭐ Subscription & usage" onPress={() => router.push('/subscription')} />
      </Card>
      <Card style={{ marginHorizontal: spacing.lg, padding: 0, overflow: 'hidden' }}>
        <ListItem title="Edit profile" onPress={() => router.push('/settings/profile')} />
        <ListItem title="Change password" onPress={() => router.push('/settings/password')} />
        <ListItem title="Enable push notifications" onPress={enablePush} />
      </Card>
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Button
          title="Sign out"
          variant="danger"
          loading={busy}
          onPress={() =>
            Alert.alert('Sign out?', undefined, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Sign out',
                style: 'destructive',
                onPress: async () => {
                  setBusy(true);
                  await logout();
                },
              },
            ])
          }
        />
        <Body style={{ textAlign: 'center', marginTop: spacing.lg }}>
          <Muted>Server: {API_URL}</Muted>
        </Body>
      </View>
    </Screen>
  );
}
