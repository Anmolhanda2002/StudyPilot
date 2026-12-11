import { useState } from 'react';
import { api, errorMessage } from '../../src/api';
import { spacing } from '../../src/theme';
import { Button, Field, H1, Muted, Notice, Screen } from '../../src/ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() }, { anonymous: true });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen keyboard>
      <H1>Reset password</H1>
      <Muted style={{ marginBottom: spacing.xl }}>We will email you a link to choose a new password.</Muted>
      {done ? <Notice tone="success" text="If an account exists for this email, a reset link has been sent. Open it on any device to set a new password." /> : null}
      {error ? <Notice tone="danger" text={error} /> : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Button title="Send reset link" onPress={submit} loading={busy} disabled={!email.trim()} />
    </Screen>
  );
}
