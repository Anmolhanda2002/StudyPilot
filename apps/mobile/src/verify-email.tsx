import type { User } from '@asp/shared';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, errorMessage } from './api';
import { useAuth } from './auth';
import { colors, font, radius, spacing } from './theme';
import { Button, Row } from './ui';

/** Reminds a signed-in user to confirm their email. The link itself opens in a browser. */
export function VerifyEmailCard() {
  const { user, setUser } = useAuth();
  const [busy, setBusy] = useState<'resend' | 'check' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  if (!user || user.emailVerified) return null;

  const resend = async () => {
    setBusy('resend');
    setNote(null);
    try {
      await api.post('/auth/resend-verification');
      setNote(`We sent a new link to ${user.email}.`);
    } catch (err) {
      setNote(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy('check');
    setNote(null);
    try {
      const me = await api.get<User>('/auth/me');
      setUser(me);
      if (!me.emailVerified) setNote('Not verified yet. Open the link in the email we sent you.');
    } catch (err) {
      setNote(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View
      style={{
        backgroundColor: colors.warningSoft,
        borderRadius: radius.md,
        padding: spacing.md,
        marginBottom: spacing.lg,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: '600', fontSize: font.md, marginBottom: 4 }}>
        ✉️ Verify your email
      </Text>
      <Text style={{ color: colors.text, fontSize: font.sm, marginBottom: spacing.md }}>
        We sent a link to {user.email}. Open it to confirm your address.
      </Text>
      {note ? (
        <Text style={{ color: colors.warning, fontSize: font.sm, marginBottom: spacing.sm }}>
          {note}
        </Text>
      ) : null}
      <Row gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <Button
            title="Resend email"
            variant="secondary"
            onPress={resend}
            loading={busy === 'resend'}
            disabled={busy !== null}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title="I've verified"
            variant="secondary"
            onPress={check}
            loading={busy === 'check'}
            disabled={busy !== null}
          />
        </View>
      </Row>
    </View>
  );
}
