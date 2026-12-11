import type { AuthPayload } from '@asp/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { api, ApiError, errorMessage } from '../../src/api';
import { useAuth } from '../../src/auth';
import { Button, Field, Muted, Notice, Screen } from '../../src/ui';

export default function ChangePassword() {
  const { acceptSession } = useAuth();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (next !== confirm) return setFieldErrors({ confirm: 'Passwords do not match' });
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      // The API revokes other sessions and returns a fresh token pair for this device.
      const payload = await api.post<AuthPayload>('/auth/change-password', { currentPassword: current, newPassword: next });
      await acceptSession(payload);
      Alert.alert('Password changed', 'Other devices were signed out.');
      router.back();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') setFieldErrors(err.fieldErrors);
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen keyboard>
      {error ? <Notice tone="danger" text={error} /> : null}
      <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" error={fieldErrors.currentPassword} />
      <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" error={fieldErrors.newPassword} />
      <Field label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry error={fieldErrors.confirm} />
      <Muted style={{ marginBottom: 16 }}>At least 8 characters with upper and lower case letters and a number.</Muted>
      <Button title="Change password" onPress={submit} loading={busy} disabled={!current || !next} />
    </Screen>
  );
}
