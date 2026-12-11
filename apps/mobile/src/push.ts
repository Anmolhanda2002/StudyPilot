import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let registeredToken: string | null = null;

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
}

/**
 * Asks for permission, obtains an Expo push token and registers it with the API.
 * Never throws: push is optional (simulators, Expo Go without a projectId, denied permission).
 */
export async function registerForPush(): Promise<{ ok: boolean; reason?: string }> {
  try {
    if (!Device.isDevice) return { ok: false, reason: 'Push notifications need a physical device' };
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return { ok: false, reason: 'Notification permission was not granted' };
    const id = projectId();
    if (!id) return { ok: false, reason: 'No EAS projectId configured (set expo.extra.eas.projectId)' };
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await api.post('/notifications/devices', { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    registeredToken = token;
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'Push registration failed' };
  }
}

/** Removes this device's token from the API (call before logging out). */
export async function unregisterPush(): Promise<void> {
  if (!registeredToken) return;
  try {
    await api.delete('/notifications/devices', { token: registeredToken });
  } catch {
    /* best effort */
  }
  registeredToken = null;
}

/** Routes the app can open from a notification's data.route. */
const KNOWN_ROUTES = [/^\/documents(\/\w+)?$/, /^\/quizzes\/\w+$/, /^\/exams\/attempts\/\w+$/, /^\/planner$/, /^\/flashcards(\/review)?$/, /^\/subscription$/, /^\/notifications$/];

export function safeRoute(route: unknown): string | null {
  if (typeof route !== 'string') return null;
  return KNOWN_ROUTES.some((r) => r.test(route)) ? route : null;
}
