import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { Card } from '../../components/Card';
import { getThemeColors, radius, spacing, typography } from '../../design/tokens';
import type { RootStackParamList } from '../../navigation/types';
import { CARE_PERIODS, type CareCalculation, type CareEvidence, type CareInsight, type CareMessageRecipient, type CareNextAction, type CareOverview, type CarePeriod, getCareOverview, getCareUnreadCount, listCareMessageRecipients } from '../../services/careService';
import { getMySubscription, type FoundationSubscription } from '../../services/subscriptionService';
import { ApiClientError } from '../../services/apiClient';
import { useAppContext } from '../../state/AppContext';
import { useCanonicalHealthSyncCoordinator } from '../../services/canonicalHealthSyncCoordinator';
import { subscribeToCareProjectionChanges } from '../../services/careRefreshEvents';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const scoreTitle: Record<string, string> = {
  recovery: 'Recovery', activity: 'Activity', sleep: 'Sleep', calm: 'Calm', mind: 'Mind', nutrition: 'Nutrition'
};

const scoreStatus = (value: string | undefined) => value ? value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Not available';
const dayLabel = (day: string | null) => day ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${day}T12:00:00.000Z`)) : 'No date';
const dateTimeLabel = (value: string | null) => value ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : 'No date';

const scoreTone = (score: number | null | undefined) => {
  if (score == null) return '#7D8792';
  if (score >= 80) return '#A9F75A';
  if (score >= 60) return '#C3B6FF';
  return '#FFB4C4';
};

const careValue = (value: { value: number; unit: string } | null) => value ? `${value.value}${value.unit === '/100' || value.unit === '%' ? value.unit : ` ${value.unit}`}` : 'Not available';
const careChange = (value: { value: number; unit: string } | null) => value == null ? null : `${value.value > 0 ? '+' : ''}${careValue(value)}`;

const evidenceFor = (overview: CareOverview, ids: string[]) => overview.evidence.filter((item) => ids.includes(item.id));

const EmptyState = ({ title, detail }: { title: string; detail: string }) => (
  <View style={styles.empty}>
    <Ionicons name="information-circle-outline" color="#A9F75A" size={22} />
    <View style={styles.emptyCopy}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDetail}>{detail}</Text>
    </View>
  </View>
);

export const CareScreen = () => {
  const navigation = useNavigation<Nav>();
  const { themeMode } = useAppContext();
  const health = useCanonicalHealthSyncCoordinator();
  const palette = getThemeColors(themeMode);
  const [period, setPeriod] = useState<CarePeriod>(7);
  const [overview, setOverview] = useState<CareOverview | null>(null);
  const [subscription, setSubscription] = useState<FoundationSubscription | null>(null);
  const [messageRecipient, setMessageRecipient] = useState<CareMessageRecipient | null>(null);
  const [careUnreadCount, setCareUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestGenerationRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const load = useCallback(async (isRefresh = false) => {
    const requestGeneration = ++requestGenerationRef.current;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [careResponse, subscriptionResponse, recipientsResponse, unreadResponse] = await Promise.all([
        getCareOverview(period),
        getMySubscription().catch(() => null),
        listCareMessageRecipients().catch(() => ({ items: [] })),
        getCareUnreadCount().catch(() => ({ unreadCount: 0 }))
      ]);
      if (!mountedRef.current || requestGeneration !== requestGenerationRef.current) return;
      setOverview(careResponse.item);
      setSubscription(subscriptionResponse);
      setMessageRecipient(recipientsResponse.items[0] ?? null);
      setCareUnreadCount(unreadResponse.unreadCount);
    } catch (loadError) {
      if (!mountedRef.current || requestGeneration !== requestGenerationRef.current) return;
      setError(loadError instanceof ApiClientError ? loadError.message : 'Care information could not be loaded right now.');
    } finally {
      if (!mountedRef.current || requestGeneration !== requestGenerationRef.current) return;
      setLoading(false);
      setRefreshing(false);
    }
  }, [period]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    if (health.lifecycle.lastUploadedAtISO) void load(true);
  }, [health.lifecycle.lastUploadedAtISO, load]);
  useEffect(() => {
    const unsubscribe = subscribeToCareProjectionChanges(() => { void load(true); });
    return () => { unsubscribe(); };
  }, [load]);

  const primaryScore = overview?.scores.find((score) => score?.scoreType === 'recovery') ?? overview?.scores.find((score) => score?.scoreValue != null) ?? null;
  const scoreInsights = overview?.insights.filter((insight) => ['recovery', 'activity', 'sleep', 'calm', 'mind', 'nutrition'].includes(insight.domain)) ?? [];
  const attentionInsights = overview?.insights.filter((insight) => insight.state !== 'AVAILABLE') ?? [];
  const recoveryTrend = overview?.trends.find((trend) => trend.scoreType === 'recovery')?.values ?? [];
  const subscriptionIsActive = subscription?.status === 'ACTIVE' || subscription?.status === 'EXPIRING_SOON';
  const supportState = messageRecipient
    ? 'CONNECTED'
    : subscriptionIsActive
      ? 'AWAITING_ASSIGNMENT'
      : subscription
        ? 'CHOOSE_PLAN'
        : 'LOOKUP_UNAVAILABLE';

  const openEvidence = (evidence: CareEvidence) => navigation.navigate('CareEvidenceDetail', { evidenceId: evidence.id });
  const openInsight = (insight: CareInsight) => {
    const evidence = overview ? evidenceFor(overview, insight.evidenceIds)[0] : null;
    if (evidence) openEvidence(evidence);
  };
  const openNextAction = (action: CareNextAction) => {
    if (action.destination === 'HEALTH_DATA') navigation.navigate('HealthData', { entryContext: 'HOME', autoSync: true });
    else if (action.destination === 'MEDICATION') navigation.navigate('MedicationCalendar');
    else if (action.destination === 'ASSESSMENT') navigation.navigate('Pss10Assessment', { mode: 'intro' });
    else if (action.destination === 'CARE_MESSAGES') navigation.navigate('CareMessages', {});
    else if (action.destination === 'REPORTS') navigation.navigate('Reports');
    else if (action.destination === 'NUTRITION') navigation.navigate('Main', { screen: 'Nutrition' });
    else navigation.navigate('Main');
  };

  return (
    <Screen
      scroll
      contentStyle={styles.screen}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor="#A9F75A" />}
    >
      <View style={styles.header}>
        <View>
          <Text style={[styles.eyebrow, { color: '#A9F75A' }]}>CARE</Text>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Your health, understood better.</Text>
          <Text style={[styles.subtitle, { color: palette.textMuted }]}>A read-only view of your connected, recorded health information.</Text>
        </View>
        <Pressable onPress={() => void load(true)} accessibilityRole="button" accessibilityLabel="Refresh Care" style={[styles.iconButton, { borderColor: palette.stroke, backgroundColor: palette.card }]}>
          <Ionicons name="refresh" size={19} color={palette.textPrimary} />
        </Pressable>
      </View>

      <View style={[styles.periodTabs, { borderColor: palette.stroke, backgroundColor: palette.card }]}>
        {CARE_PERIODS.map((value) => {
          const selected = period === value;
          return <Pressable key={value} onPress={() => setPeriod(value)} accessibilityRole="button" accessibilityState={{ selected }} style={[styles.periodTab, selected && styles.periodTabSelected]}>
            <Text style={[styles.periodText, { color: selected ? '#172010' : palette.textSecondary }]}>{value}D</Text>
          </Pressable>;
        })}
      </View>

      {loading && !overview ? <View style={styles.loading}><ActivityIndicator color="#A9F75A" /><Text style={[styles.subtitle, { color: palette.textMuted }]}>Loading your Care overview…</Text></View> : null}
      {error ? <Card><EmptyState title="Care is temporarily unavailable" detail={error} /><Pressable onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></Card> : null}

      {overview ? <>
        <Card style={styles.heroCard}>
          <View style={styles.heroTopline}>
            <View>
              <Text style={[styles.heroLabel, { color: palette.textMuted }]}>PERSONAL HEALTH UPDATE</Text>
              <Text style={[styles.heroTitle, { color: palette.textPrimary }]}>{primaryScore?.scoreType ? scoreTitle[primaryScore.scoreType] ?? 'Health overview' : 'Health overview'}</Text>
            </View>
            <View style={[styles.scoreBadge, { borderColor: scoreTone(primaryScore?.scoreValue), backgroundColor: `${scoreTone(primaryScore?.scoreValue)}1F` }]}>
              <Text style={[styles.scoreValue, { color: scoreTone(primaryScore?.scoreValue) }]}>{primaryScore?.scoreValue == null ? '—' : Math.round(primaryScore.scoreValue)}</Text>
              <Text style={[styles.scoreUnit, { color: palette.textSecondary }]}>/100</Text>
            </View>
          </View>
          <Text style={[styles.heroBody, { color: palette.textSecondary }]}>
            {primaryScore?.scoreValue == null ? 'No available persisted score is being substituted. Connect and record eligible information to populate this view.' : `Available from the existing ${primaryScore.calculationVersion} score for ${dayLabel(primaryScore.healthDay)}.`}
          </Text>
          <View style={styles.scoreMeta}>
            <Ionicons name={primaryScore?.scoreValue == null ? 'time-outline' : 'checkmark-circle-outline'} color="#A9F75A" size={16} />
            <Text style={[styles.scoreMetaText, { color: palette.textMuted }]}>{scoreStatus(primaryScore?.scoreStatus)}</Text>
          </View>
        </Card>

        <Card>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Consistency</Text>
              <Text style={[styles.sectionCaption, { color: palette.textMuted }]}>From the selected {overview.range.periodDays}-day window</Text>
            </View>
            <Ionicons name="pulse-outline" size={22} color="#C3B6FF" />
          </View>
          <View style={styles.statsRow}>
            <View style={styles.stat}><Text style={[styles.statValue, { color: palette.textPrimary }]}>{overview.consistency.sourceDays}</Text><Text style={[styles.statLabel, { color: palette.textMuted }]}>source days</Text></View>
            <View style={[styles.statDivider, { backgroundColor: palette.stroke }]} />
            <View style={styles.stat}><Text style={[styles.statValue, { color: palette.textPrimary }]}>{overview.consistency.scoreDays}</Text><Text style={[styles.statLabel, { color: palette.textMuted }]}>score days</Text></View>
            <View style={[styles.statDivider, { backgroundColor: palette.stroke }]} />
            <View style={styles.stat}><Text style={[styles.statValue, { color: palette.textPrimary }]}>{overview.consistency.availableMetricTypes.length}</Text><Text style={[styles.statLabel, { color: palette.textMuted }]}>metric types</Text></View>
          </View>
        </Card>

        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Health intelligence</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>Existing score records</Text></View>
        <View style={styles.insightGrid}>
          {scoreInsights.map((insight) => <InsightCard key={insight.id} insight={insight} palette={palette} onPress={() => openInsight(insight)} />)}
        </View>

        <Card>
          <View style={styles.sectionHeading}>
            <View><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Recovery trend</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>Recorded days only — gaps remain visible</Text></View>
            <Ionicons name="trending-up-outline" color="#A9F75A" size={22} />
          </View>
          <View style={styles.trendRow}>
            {Array.from({ length: overview.range.periodDays }, (_, index) => {
              const day = new Date(`${overview.range.startDay}T12:00:00.000Z`);
              day.setUTCDate(day.getUTCDate() + index);
              const date = day.toISOString().slice(0, 10);
              const entry = recoveryTrend.find((item) => item.healthDay === date);
              return <View key={date} style={styles.trendItem}>
                <View style={[styles.trendDot, entry?.scoreValue != null && { backgroundColor: scoreTone(entry.scoreValue), opacity: Math.max(0.34, entry.scoreValue / 100) }]} />
                <Text style={[styles.trendValue, { color: palette.textPrimary }]}>{entry?.scoreValue == null ? '—' : Math.round(entry.scoreValue)}</Text>
                <Text style={[styles.trendDay, { color: palette.textMuted }]}>{new Intl.DateTimeFormat('en', { weekday: 'narrow' }).format(day)}</Text>
              </View>;
            })}
          </View>
          {recoveryTrend.length === 0 ? <Text style={[styles.sectionCaption, { color: palette.textMuted }]}>There are no persisted Recovery scores in this selected window.</Text> : null}
        </Card>

        <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Your health record</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>Available evidence</Text></View>
        <View style={styles.insightGrid}>
          {overview.insights.filter((insight) => ['medication', 'body', 'reports'].includes(insight.domain)).map((insight) => <InsightCard key={insight.id} insight={insight} palette={palette} onPress={() => openInsight(insight)} />)}
        </View>

        <View style={styles.sectionHeading}><View><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Care measures</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>Authoritative longitudinal records only</Text></View><Ionicons name="analytics-outline" color="#A9F75A" size={22} /></View>
        <View style={styles.calculationList}>
          {overview.calculations.map((calculation) => <CareCalculationCard key={calculation.id} calculation={calculation} palette={palette} onPress={() => {
            const evidence = evidenceFor(overview, calculation.evidenceIds)[0];
            if (evidence) openEvidence(evidence);
          }} />)}
        </View>

        {overview.crossDomainInsights.length ? <Card>
          <View style={styles.sectionHeading}><View><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Evidence in context</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>Related records, never causal conclusions</Text></View><Ionicons name="git-network-outline" color="#C3B6FF" size={22} /></View>
          {overview.crossDomainInsights.map((insight) => <View key={insight.id} style={[styles.contextRow, { borderTopColor: palette.stroke }]}><Text style={[styles.contextTitle, { color: palette.textPrimary }]}>{insight.title}</Text><Text style={[styles.contextDetail, { color: palette.textSecondary }]}>{insight.detail}</Text></View>)}
        </Card> : null}

        {overview.nextActions.length ? <Card>
          <View style={styles.sectionHeading}><View><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Next steps</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>Available existing actions</Text></View><Ionicons name="arrow-forward-circle-outline" color="#A9F75A" size={22} /></View>
          {overview.nextActions.map((action) => <Pressable key={action.id} onPress={() => openNextAction(action)} style={[styles.action, { borderColor: palette.stroke }]} accessibilityRole="button" accessibilityLabel={action.title}><View style={styles.actionCopy}><Text style={[styles.actionText, { color: palette.textPrimary }]}>{action.title}</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>{action.detail}</Text></View><Ionicons name="chevron-forward" color={palette.textMuted} size={17} /></Pressable>)}
        </Card> : null}

        {attentionInsights.length ? <Card style={styles.attentionCard}>
          <View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Needs more information</Text><Ionicons name="information-circle-outline" color="#C3B6FF" size={22} /></View>
          {attentionInsights.slice(0, 4).map((insight) => <Text key={insight.id} style={[styles.attentionText, { color: palette.textSecondary }]}>• {insight.title}</Text>)}
        </Card> : null}

        <Card>
          <View style={styles.sectionHeading}><View><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Recent timeline</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>Existing activity and record events</Text></View><Ionicons name="time-outline" color="#C3B6FF" size={22} /></View>
          {overview.timeline.length ? overview.timeline.slice(0, 6).map((item) => <View key={item.id} style={[styles.timelineItem, { borderTopColor: palette.stroke }]}><View style={styles.timelineDot} /><View style={styles.timelineCopy}><Text style={[styles.timelineTitle, { color: palette.textPrimary }]}>{item.title}</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>{dateTimeLabel(item.occurredAtISO)}</Text></View></View>) : <EmptyState title="No timeline events in this window" detail="Recorded health evidence remains available above when present." />}
        </Card>

        <Card>
          <View style={styles.sectionHeading}><View><Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Professional support</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>{supportState === 'CONNECTED' ? 'Your active professional connection is available.' : supportState === 'AWAITING_ASSIGNMENT' ? 'Your subscription is active while professional assignment is pending.' : supportState === 'CHOOSE_PLAN' ? 'Choose a plan to access professional support.' : 'Subscription status could not be confirmed. Try again when you are connected.'}</Text></View><Ionicons name="people-outline" color="#A9F75A" size={22} /></View>
          {messageRecipient ? <View style={styles.professionalIdentity}>{messageRecipient.consultant?.profile_photo_url ? <Image source={{ uri: messageRecipient.consultant.profile_photo_url }} style={styles.professionalPhoto} accessibilityLabel={`${messageRecipient.consultant.display_name ?? 'Professional'} profile photo`} /> : <View style={styles.professionalPhotoFallback}><Ionicons name="person-outline" color="#A9F75A" size={18} /></View>}<View style={styles.professionalCopy}><Text style={[styles.professionalName, { color: palette.textPrimary }]}>{messageRecipient.consultant?.display_name?.trim() || 'Connected professional'}</Text>{messageRecipient.consultant?.headline?.trim() ? <Text style={[styles.sectionCaption, { color: palette.textMuted }]}>{messageRecipient.consultant.headline}</Text> : null}</View></View> : null}
          <View style={styles.supportActions}>
            {supportState === 'CONNECTED' ? <>
              <Action label="View consultant" icon="person-outline" palette={palette} onPress={() => navigation.navigate('MyConsultants')} />
              <Action label="Book consultation" icon="calendar-outline" palette={palette} onPress={() => navigation.navigate('ConsultantBooking')} />
              <Action label={careUnreadCount ? `Messages · ${careUnreadCount} unread` : 'Open messages'} icon="chatbubble-ellipses-outline" palette={palette} onPress={() => navigation.navigate('CareMessages', {})} />
            </> : null}
            {supportState === 'AWAITING_ASSIGNMENT' ? <Action label="View subscription" icon="card-outline" palette={palette} onPress={() => navigation.navigate('MySubscription')} /> : null}
            {supportState === 'CHOOSE_PLAN' ? <Action label="Choose plan" icon="card-outline" palette={palette} onPress={() => navigation.navigate('SubscriptionPlans', { source: 'subscription_management' })} /> : null}
            {supportState === 'LOOKUP_UNAVAILABLE' ? <Action label="Retry support lookup" icon="refresh-outline" palette={palette} onPress={() => void load(true)} /> : null}
          </View>
        </Card>
      </> : null}
    </Screen>
  );
};

const InsightCard = ({ insight, palette, onPress }: { insight: CareInsight; palette: ReturnType<typeof getThemeColors>; onPress: () => void }) => {
  const isAvailable = insight.state === 'AVAILABLE';
  return <Pressable onPress={onPress} disabled={!insight.evidenceIds.length} style={({ pressed }) => [styles.insightCard, { borderColor: palette.stroke, backgroundColor: palette.card, opacity: pressed ? 0.86 : 1 }, !insight.evidenceIds.length && styles.insightDisabled]} accessibilityRole="button" accessibilityLabel={insight.title}>
    <Ionicons name={isAvailable ? 'checkmark-circle-outline' : insight.state === 'PARTIAL' ? 'information-circle-outline' : 'remove-circle-outline'} color={isAvailable ? '#A9F75A' : '#C3B6FF'} size={20} />
    <Text style={[styles.insightTitle, { color: palette.textPrimary }]}>{insight.title}</Text>
    <Text style={[styles.insightDetail, { color: palette.textMuted }]} numberOfLines={3}>{insight.detail}</Text>
  </Pressable>;
};

const CareCalculationCard = ({ calculation, palette, onPress }: { calculation: CareCalculation; palette: ReturnType<typeof getThemeColors>; onPress: () => void }) => {
  const available = calculation.current != null;
  return <Pressable onPress={onPress} disabled={!calculation.evidenceIds.length} accessibilityRole="button" accessibilityLabel={calculation.title} style={[styles.calculationCard, { borderColor: palette.stroke, backgroundColor: palette.card }, !calculation.evidenceIds.length && styles.insightDisabled]}>
    <View style={styles.calculationHeader}><View style={styles.calculationCopy}><Text style={[styles.calculationTitle, { color: palette.textPrimary }]}>{calculation.title}</Text><Text style={[styles.sectionCaption, { color: palette.textMuted }]}>{calculation.state.replace(/_/g, ' ').toLowerCase()}</Text></View><Text style={[styles.calculationValue, { color: available ? '#A9F75A' : palette.textMuted }]}>{careValue(calculation.current)}</Text></View>
    {calculation.previous ? <Text style={[styles.calculationComparison, { color: palette.textSecondary }]}>Previous {careValue(calculation.previous)}{calculation.change ? ` · ${careChange(calculation.change)}` : ''}</Text> : null}
    <Text style={[styles.calculationLimitation, { color: palette.textMuted }]} numberOfLines={2}>{calculation.limitations[0]}</Text>
  </Pressable>;
};

const Action = ({ label, icon, palette, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; palette: ReturnType<typeof getThemeColors>; onPress: () => void }) => <Pressable onPress={onPress} style={[styles.action, { borderColor: palette.stroke }]} accessibilityRole="button"><Ionicons name={icon} color="#A9F75A" size={19} /><Text style={[styles.actionText, { color: palette.textPrimary }]}>{label}</Text><Ionicons name="chevron-forward" color={palette.textMuted} size={17} /></Pressable>;

const styles = StyleSheet.create({
  screen: { paddingBottom: 132, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  eyebrow: { ...typography.badge, letterSpacing: 1.8 }, title: { ...typography.titleXL, marginTop: 3 }, subtitle: { ...typography.body, marginTop: 4, maxWidth: 310 },
  iconButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  periodTabs: { flexDirection: 'row', borderRadius: radius.pill, borderWidth: 1, padding: 4, gap: 4 }, periodTab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: radius.pill }, periodTabSelected: { backgroundColor: '#A9F75A' }, periodText: { ...typography.bodyStrong },
  loading: { minHeight: 164, alignItems: 'center', justifyContent: 'center', gap: spacing.sm }, heroCard: { gap: spacing.md, borderColor: '#A9F75A' }, heroTopline: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md }, heroLabel: { ...typography.badge, letterSpacing: 1.25 }, heroTitle: { ...typography.section, marginTop: 5 }, heroBody: { ...typography.body }, scoreBadge: { minWidth: 82, borderWidth: 1, borderRadius: 18, paddingVertical: 10, alignItems: 'center', flexDirection: 'row', justifyContent: 'center' }, scoreValue: { ...typography.metric, fontSize: 30, lineHeight: 36 }, scoreUnit: { ...typography.caption }, scoreMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 }, scoreMetaText: { ...typography.caption },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }, sectionTitle: { ...typography.sectionTitle }, sectionCaption: { ...typography.caption, marginTop: 2 }, statsRow: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between' }, stat: { flex: 1, alignItems: 'center', gap: 3 }, statDivider: { width: 1 }, statValue: { ...typography.metricSmall }, statLabel: { ...typography.caption, textAlign: 'center' },
  insightGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, insightCard: { width: '48%', flexGrow: 1, minHeight: 145, borderRadius: radius.md, borderWidth: 1, padding: spacing.sm, gap: 7 }, insightDisabled: { opacity: 0.72 }, insightTitle: { ...typography.bodyStrong }, insightDetail: { ...typography.caption },
  calculationList: { gap: spacing.xs }, calculationCard: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, gap: 5 }, calculationHeader: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between', alignItems: 'flex-start' }, calculationCopy: { flex: 1 }, calculationTitle: { ...typography.bodyStrong }, calculationValue: { ...typography.bodyStrong, textAlign: 'right', maxWidth: '46%' }, calculationComparison: { ...typography.caption }, calculationLimitation: { ...typography.caption }, contextRow: { borderTopWidth: 1, paddingTop: spacing.sm, marginTop: spacing.sm, gap: 3 }, contextTitle: { ...typography.bodyStrong }, contextDetail: { ...typography.caption },
  trendRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, overflow: 'hidden' }, trendItem: { flex: 1, minWidth: 28, alignItems: 'center', gap: 5 }, trendDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#30363D' }, trendValue: { ...typography.badge }, trendDay: { ...typography.caption, fontSize: 10 },
  attentionCard: { borderColor: '#C3B6FF', gap: 8 }, attentionText: { ...typography.body }, timelineItem: { flexDirection: 'row', gap: spacing.sm, borderTopWidth: 1, paddingTop: spacing.sm, marginTop: spacing.sm }, timelineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#A9F75A', marginTop: 5 }, timelineCopy: { flex: 1 }, timelineTitle: { ...typography.bodyStrong },
  supportActions: { gap: spacing.xs }, professionalIdentity: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, professionalPhoto: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#172010' }, professionalPhotoFallback: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#172010', alignItems: 'center', justifyContent: 'center' }, professionalCopy: { flex: 1, gap: 2 }, professionalName: { ...typography.bodyStrong }, action: { borderWidth: 1, borderRadius: radius.md, minHeight: 50, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, actionCopy: { flex: 1 }, actionText: { ...typography.bodyStrong, flex: 1 },
  empty: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', paddingVertical: spacing.xs }, emptyCopy: { flex: 1, gap: 3 }, emptyTitle: { ...typography.bodyStrong, color: '#FFFFFF' }, emptyDetail: { ...typography.caption, color: '#98A1AA' }, retry: { alignSelf: 'flex-start', paddingVertical: spacing.xs }, retryText: { ...typography.bodyStrong, color: '#A9F75A' }
});
