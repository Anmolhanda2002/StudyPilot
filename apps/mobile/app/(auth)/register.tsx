import { useState } from 'react';
import { ApiError, errorMessage } from '../../src/api';
import { useAuth } from '../../src/auth';
import { spacing } from '../../src/theme';
import { Button, Field, H1, Muted, Notice, Screen } from '../../src/ui';

export default function Register() {
  const { register } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') setFieldErrors(err.fieldErrors);
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen keyboard>
      <H1>Create your account</H1>
      <Muted style={{ marginBottom: spacing.xl }}>Free plan includes AI tutor, quizzes and flashcards.</Muted>
      {error ? <Notice tone="danger" text={error} /> : null}
      <Field label="Full name" value={form.name} onChangeText={set('name')} autoComplete="name" error={fieldErrors.name} />
      <Field label="Email" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={fieldErrors.email} />
      <Field
        label="Password"
        value={form.password}
        onChangeText={set('password')}
        secureTextEntry
        autoComplete="new-password"
        error={fieldErrors.password}
        placeholder="At least 8 characters, mixed case and a number"
      />
      <Button title="Create account" onPress={submit} loading={busy} />
    </Screen>
  );
}
