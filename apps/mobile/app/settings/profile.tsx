import type { User } from '@asp/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { api, ApiError, errorMessage } from '../../src/api';
import { useAuth } from '../../src/auth';
import { Button, ChipGroup, Field, Label, Notice, Screen } from '../../src/ui';

export default function EditProfile() {
  const { user, setUser } = useAuth();
  const router = useRouter();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [language, setLanguage] = useState(user?.preferredLanguage ?? 'en');
  const [goal, setGoal] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const body: Record<string, unknown> = {};
    if (name.trim() && name.trim() !== user?.name) body.name = name.trim();
    if (phone.trim() !== (user?.phone ?? '') && phone.trim()) body.phone = phone.trim();
    if (language !== user?.preferredLanguage) body.preferredLanguage = language;
    const g = Number.parseInt(goal, 10);
    if (goal && Number.isFinite(g)) body.dailyGoalMinutes = g;
    if (!Object.keys(body).length) {
      setBusy(false);
      router.back();
      return;
    }
    try {
      const updated = await api.patch<User>('/users/me', body);
      setUser({ ...user!, ...updated });
      Alert.alert('Profile updated');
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
      <Field label="Name" value={name} onChangeText={setName} error={fieldErrors.name} />
      <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" error={fieldErrors.phone} />
      <Label>Preferred language</Label>
      <ChipGroup
        options={[
          { value: 'en', label: 'English' },
          { value: 'hi', label: 'हिन्दी' },
          { value: 'pa', label: 'ਪੰਜਾਬੀ' },
        ]}
        value={language}
        onChange={setLanguage}
      />
      <Field label="Daily study goal (minutes)" value={goal} onChangeText={setGoal} keyboardType="number-pad" placeholder="e.g. 90" error={fieldErrors.dailyGoalMinutes} />
      <Button title="Save" onPress={save} loading={busy} />
    </Screen>
  );
}
