import { formatMinor, type MySubscription, type Plan } from '@asp/shared';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { api } from '../src/api';
import { formatDate } from '../src/format';
import { colors, spacing } from '../src/theme';
import { Badge, Body, Card, ErrorView, H2, Loading, Muted, Notice, ProgressBar, Row, Screen, SectionTitle } from '../src/ui';

function Meter({ label, used, limit, unit = '' }: { label: string; used: number; limit: number; unit?: string }) {
  const pct = limit ? (used / limit) * 100 : 0;
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <Body>{label}</Body>
        <Muted>
          {used}
          {unit} / {limit}
          {unit}
        </Muted>
      </Row>
      <ProgressBar value={pct} color={pct >= 90 ? colors.danger : pct >= 70 ? colors.warning : colors.primary} />
    </View>
  );
}

export default function Subscription() {
  const me = useQuery({ queryKey: ['subscription', 'me'], queryFn: () => api.get<MySubscription>('/subscriptions/me') });
  const plans = useQuery({ queryKey: ['subscription', 'plans'], queryFn: () => api.get<Plan[]>('/subscriptions/plans') });

  if (me.isLoading) return <Loading />;
  if (me.error || !me.data) return <ErrorView error={me.error} onRetry={() => me.refetch()} />;
  const s = me.data;
  const current = plans.data?.find((p) => p.key === s.plan);

  return (
    <Screen refreshing={me.isRefetching} onRefresh={() => me.refetch()}>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{current?.name ?? s.plan} plan</H2>
          <Badge label={s.status} tone="success" />
        </Row>
        {s.currentPeriodEnd ? (
          <Muted>
            {s.subscription?.cancelAtPeriodEnd ? 'Ends' : 'Renews'} on {formatDate(s.currentPeriodEnd)}
          </Muted>
        ) : null}
      </Card>
      <SectionTitle title="Usage" />
      <Card>
        <Meter label="AI requests today" used={s.usage.aiRequestsToday} limit={s.limits.aiRequestsPerDay} />
        <Meter label="Uploads this month" used={s.usage.uploadsThisMonth} limit={s.limits.documentUploadsPerMonth} />
        <Meter label="Storage" used={s.usage.storageUsedMb} limit={s.limits.storageMb} unit=" MB" />
        <Muted>Max file size: {s.limits.maxDocumentSizeMb} MB</Muted>
      </Card>
      {s.plan === 'free' ? <Notice text="Upgrades are handled on the web app (Settings → Subscription). Your new limits apply here immediately." /> : null}
      {plans.data ? (
        <>
          <SectionTitle title="Plans" />
          {plans.data.map((p) => (
            <Card key={p.key} style={p.key === s.plan ? { borderColor: colors.primary, borderWidth: 1.5 } : undefined}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Body style={{ fontWeight: '700' }}>{p.name}</Body>
                <Body>{p.priceMinor ? `${formatMinor(p.priceMinor, p.currency)} / ${p.periodDays} days` : p.selfServe ? 'Free' : 'Via institution'}</Body>
              </Row>
              <Muted style={{ marginBottom: spacing.xs }}>{p.description}</Muted>
              {p.features.map((f) => (
                <Muted key={f}>• {f}</Muted>
              ))}
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
