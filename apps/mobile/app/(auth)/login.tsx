import { Link } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { ApiError, API_URL, errorMessage } from '../../src/api';
import { useAuth } from '../../src/auth';
import { colors, spacing } from '../../src/theme';
import { Button, Field, H1, Muted, Notice, Screen } from '../../src/ui';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !password) return setError('Enter your email and password');
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'NETWORK_ERROR' ? `Cannot reach the server at ${API_URL}.` : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']} keyboard>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text style={{ fontSize: 44, marginBottom: spacing.sm }}>📚</Text>
        <H1>Welcome back</H1>
        <Muted style={{ marginBottom: spacing.xl }}>Sign in to continue your preparation.</Muted>
        {error ? <Notice tone="danger" text={error} /> : null}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" onSubmitEditing={submit} returnKeyType="go" />
        <Button title="Sign in" onPress={submit} loading={busy} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.lg }}>
          <Link href="/forgot-password" style={{ color: colors.primary, fontWeight: '600' }}>
            Forgot password?
          </Link>
          <Link href="/register" style={{ color: colors.primary, fontWeight: '600' }}>
            Create account
          </Link>
        </View>
      </View>
    </Screen>
  );
}
