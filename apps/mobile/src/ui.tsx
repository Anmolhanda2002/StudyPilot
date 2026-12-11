import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { errorMessage } from './api';
import { colors, font, radius, spacing } from './theme';

// ------------------------------------------------------------------ layout
export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  edges = ['bottom'],
  keyboard = false,
  padded = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: Edge[];
  keyboard?: boolean;
  padded?: boolean;
}) {
  const content = scroll ? (
    <ScrollView
      contentContainerStyle={[padded && styles.padded, { flexGrow: 1 }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, padded && styles.padded]}>{children}</View>
  );
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {keyboard ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

export function Row({
  children,
  style,
  gap = spacing.sm,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
  );
}

export function Card({
  children,
  style,
  onPress,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }, style]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

// ------------------------------------------------------------------ text
type TxtProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };
export const H1 = ({ children, style }: TxtProps) => (
  <Text style={[styles.h1, style]}>{children}</Text>
);
export const H2 = ({ children, style }: TxtProps) => (
  <Text style={[styles.h2, style]}>{children}</Text>
);
export const H3 = ({ children, style, numberOfLines }: TxtProps) => (
  <Text style={[styles.h3, style]} numberOfLines={numberOfLines}>
    {children}
  </Text>
);
export const Body = ({ children, style, numberOfLines }: TxtProps) => (
  <Text style={[styles.body, style]} numberOfLines={numberOfLines}>
    {children}
  </Text>
);
export const Muted = ({ children, style, numberOfLines }: TxtProps) => (
  <Text style={[styles.muted, style]} numberOfLines={numberOfLines}>
    {children}
  </Text>
);
export const Label = ({ children, style }: TxtProps) => (
  <Text style={[styles.label, style]}>{children}</Text>
);

export function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <Row
      style={{ justifyContent: 'space-between', marginTop: spacing.lg, marginBottom: spacing.sm }}
    >
      <H3>{title}</H3>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={{ color: colors.primary, fontWeight: '600' }}>{action}</Text>
        </Pressable>
      ) : null}
    </Row>
  );
}

// ------------------------------------------------------------------ controls
export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
  small,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const v = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
    secondary: { bg: colors.primarySoft, fg: colors.primaryDark, border: colors.primarySoft },
    ghost: { bg: 'transparent', fg: colors.primary, border: colors.border },
    danger: { bg: colors.dangerSoft, fg: colors.danger, border: colors.dangerSoft },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.55 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <Text style={[styles.buttonText, small && { fontSize: font.sm }, { color: v.fg }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  error,
  secureTextEntry,
  ...props
}: TextInputProps & { label?: string; error?: string }) {
  // Password fields (secureTextEntry) get a show/hide (eye) toggle.
  const [visible, setVisible] = useState(false);
  const input = (
    <TextInput
      placeholderTextColor={colors.muted}
      autoCapitalize={secureTextEntry ? 'none' : props.autoCapitalize}
      autoCorrect={secureTextEntry ? false : props.autoCorrect}
      {...props}
      secureTextEntry={secureTextEntry && !visible}
      style={[
        styles.input,
        props.multiline && { minHeight: 90, textAlignVertical: 'top' },
        secureTextEntry && { paddingRight: 44 },
        error ? { borderColor: colors.danger } : null,
        props.style,
      ]}
    />
  );
  return (
    <View style={{ marginBottom: spacing.md }}>
      {label ? <Label>{label}</Label> : null}
      {secureTextEntry ? (
        <View style={{ justifyContent: 'center' }}>
          {input}
          <Pressable
            onPress={() => setVisible((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            style={styles.eye}
          >
            <Ionicons
              name={visible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.muted}
            />
          </Pressable>
        </View>
      ) : (
        input
      )}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        active && { backgroundColor: colors.primary, borderColor: colors.primary },
      ]}
    >
      <Text
        style={{ color: active ? colors.white : colors.text, fontSize: font.sm, fontWeight: '500' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}
    >
      {options.map((o) => (
        <Chip
          key={o.value}
          label={o.label}
          active={o.value === value}
          onPress={() => onChange(o.value)}
        />
      ))}
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'primary';
}) {
  const t = {
    neutral: [colors.border, colors.muted],
    success: [colors.successSoft, colors.success],
    warning: [colors.warningSoft, colors.warning],
    danger: [colors.dangerSoft, colors.danger],
    primary: [colors.primarySoft, colors.primaryDark],
  }[tone];
  return (
    <View
      style={{
        backgroundColor: t[0],
        borderRadius: radius.pill,
        paddingHorizontal: 8,
        paddingVertical: 2,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color: t[1], fontSize: font.xs, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function ProgressBar({
  value,
  color = colors.primary,
  height = 8,
}: {
  value: number;
  color?: string;
  height?: number;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View
      style={{ height, backgroundColor: colors.border, borderRadius: height, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct}%`, height, backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card style={{ flex: 1, padding: spacing.md }}>
      <Muted style={{ fontSize: font.xs }}>{label}</Muted>
      <Text style={{ fontSize: font.xl, fontWeight: '700', color: colors.text, marginTop: 2 }}>
        {value}
      </Text>
      {hint ? <Muted style={{ fontSize: font.xs }}>{hint}</Muted> : null}
    </Card>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
  left,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  left?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.listItem,
        pressed && onPress ? { backgroundColor: colors.bg } : null,
      ]}
    >
      {left}
      <View style={{ flex: 1 }}>
        <Body style={{ fontWeight: '600' }} numberOfLines={2}>
          {title}
        </Body>
        {subtitle ? <Muted numberOfLines={2}>{subtitle}</Muted> : null}
      </View>
      {right ??
        (onPress ? <Text style={{ color: colors.muted, fontSize: font.lg }}>›</Text> : null)}
    </Pressable>
  );
}

// ------------------------------------------------------------------ states
export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      {label ? <Muted style={{ marginTop: spacing.sm }}>{label}</Muted> : null}
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={{ fontSize: 32 }}>⚠️</Text>
      <Body style={{ textAlign: 'center', marginVertical: spacing.sm }}>{errorMessage(error)}</Body>
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({
  icon = '📭',
  title,
  message,
  action,
  onAction,
}: {
  icon?: string;
  title: string;
  message?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={[styles.center, { paddingVertical: spacing.xxl }]}>
      <Text style={{ fontSize: 40 }}>{icon}</Text>
      <H3 style={{ marginTop: spacing.sm, textAlign: 'center' }}>{title}</H3>
      {message ? (
        <Muted style={{ textAlign: 'center', marginTop: spacing.xs }}>{message}</Muted>
      ) : null}
      {action && onAction ? (
        <Button title={action} onPress={onAction} style={{ marginTop: spacing.lg }} />
      ) : null}
    </View>
  );
}

export function Notice({
  text,
  tone = 'primary',
}: {
  text: string;
  tone?: 'primary' | 'warning' | 'danger' | 'success';
}) {
  const bg = {
    primary: colors.primarySoft,
    warning: colors.warningSoft,
    danger: colors.dangerSoft,
    success: colors.successSoft,
  }[tone];
  const fg = {
    primary: colors.primaryDark,
    warning: colors.warning,
    danger: colors.danger,
    success: colors.success,
  }[tone];
  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: radius.md,
        padding: spacing.md,
        marginBottom: spacing.md,
      }}
    >
      <Text style={{ color: fg, fontSize: font.sm }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  padded: { padding: spacing.lg, paddingBottom: spacing.xxl },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  h1: { fontSize: font.xxl, fontWeight: '700', color: colors.text },
  h2: { fontSize: font.xl, fontWeight: '700', color: colors.text },
  h3: { fontSize: font.lg, fontWeight: '600', color: colors.text },
  body: { fontSize: font.md, color: colors.text, lineHeight: 22 },
  muted: { fontSize: font.sm, color: colors.muted, lineHeight: 20 },
  label: { fontSize: font.sm, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  buttonSmall: { minHeight: 36, paddingHorizontal: spacing.md },
  buttonText: { fontSize: font.md, fontWeight: '600' },
  input: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    fontSize: font.md,
    color: colors.text,
  },
  fieldError: { color: colors.danger, fontSize: font.xs, marginTop: 4 },
  eye: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
});
