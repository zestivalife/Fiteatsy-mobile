import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppBackButton } from '../../components/AppBackButton';
import { Screen } from '../../components/Screen';
import { getThemeColors, radius, spacing, typography } from '../../design/tokens';
import type { RootStackParamList } from '../../navigation/types';
import {
  useCanonicalHealthSyncCoordinator,
  type CanonicalHealthMetricState
} from '../../services/canonicalHealthSyncCoordinator';
import { useAppContext } from '../../state/AppContext';
import { useHealthConnectProviderAvailability } from '../../hooks/useHealthConnectProviderAvailability';
import { healthConnectProviderGuidance } from '../../utils/healthConnectProviderPresentation';

type Props = NativeStackScreenProps<RootStackParamList, 'HealthData'>;
type Section = 'Activity' | 'Sleep' | 'Heart & Vitals' | 'Body & Mind';
type MetricPresentation = {
  section: Section;
  period: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  accent: string;
};

const metricPresentation: Record<string, MetricPresentation> = {
  steps: { section: 'Activity', period: '12:00 AM – Now', icon: 'footsteps-outline', accent: '#FF6B35' },
  distance: { section: 'Activity', period: '12:00 AM – Now', icon: 'walk-outline', accent: '#32D74B' },
  active_energy: { section: 'Activity', period: '12:00 AM – Now', icon: 'flame-outline', accent: '#FF453A' },
  exercise: { section: 'Activity', period: '12:00 AM – Now', icon: 'fitness-outline', accent: '#FF9F0A' },
  workout: { section: 'Activity', period: '12:00 AM – Now', icon: 'barbell-outline', accent: '#BF5AF2' },
  sleep: { section: 'Sleep', period: 'Last sleep window', icon: 'bed-outline', accent: '#7D7AFF' },
  heart_rate: { section: 'Heart & Vitals', period: 'Latest today', icon: 'heart', accent: '#FF375F' },
  resting_heart_rate: { section: 'Heart & Vitals', period: '12:00 AM – Now', icon: 'heart-outline', accent: '#FF375F' },
  hrv_sdnn: { section: 'Heart & Vitals', period: 'Latest 35 days', icon: 'pulse-outline', accent: '#FF2D55' },
  hrv_rmssd: { section: 'Heart & Vitals', period: 'Latest 35 days', icon: 'pulse-outline', accent: '#FF2D55' },
  spo2: { section: 'Heart & Vitals', period: 'Latest 35 days', icon: 'water-outline', accent: '#30D5C8' },
  respiratory_rate: { section: 'Heart & Vitals', period: 'Latest 35 days', icon: 'analytics-outline', accent: '#64D2FF' },
  weight: { section: 'Body & Mind', period: 'Latest measurement', icon: 'scale-outline', accent: '#FFD60A' },
  hydration: { section: 'Body & Mind', period: '12:00 AM – Now', icon: 'water-outline', accent: '#32D74B' }
};

const sectionOrder: Section[] = ['Activity', 'Sleep', 'Heart & Vitals', 'Body & Mind'];

const formatValue = (metric: CanonicalHealthMetricState) => {
  const observation = metric.observation;
  if (!observation) return 'No Data';
  if (observation.metricType === 'sleep_minutes') {
    return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(observation.value / 60)} hr`;
  }
  const maximumFractionDigits = ['steps', 'active_minutes', 'workout_minutes'].includes(observation.metricType) ? 0 : 1;
  const value = new Intl.NumberFormat(undefined, { maximumFractionDigits }).format(observation.value);
  return `${value} ${observation.unit}`.trim();
};

const statusLabel = (metric: CanonicalHealthMetricState) => {
  if (metric.queryState === 'DATA_AVAILABLE') return 'available locally';
  if (metric.queryState === 'QUERYING') return 'reading';
  if (metric.queryState === 'TIMEOUT') return 'timed out';
  if (metric.queryState === 'ERROR') return 'needs attention';
  return 'no recent data';
};

export const HealthDataScreen = ({ navigation, route }: Props) => {
  const { themeMode, onboarding, setOnboarding, setWearableSetupCompleted, authSession } = useAppContext();
  const palette = getThemeColors(themeMode);
  const health = useCanonicalHealthSyncCoordinator();
  const healthConnectProvider = useHealthConnectProviderAvailability();
  const connected = health.providerState === 'CONNECTED';
  const androidHealthConnectGuidance = Platform.OS === 'android'
    ? healthConnectProviderGuidance(healthConnectProvider.availability === 'NOT_APPLICABLE' ? 'CHECK_FAILED' : healthConnectProvider.availability)
    : null;
  const hasPartialHealthConnectAccess = Platform.OS === 'android'
    && healthConnectProvider.availability === 'AVAILABLE'
    && healthConnectProvider.permissionState === 'PARTIAL';
  const sourceSubtitle = androidHealthConnectGuidance?.body
    ?? (hasPartialHealthConnectAccess
      ? 'Some authorised Health Connect categories are available on this device.'
      : connected
        ? `Live data available from ${health.sourceName}`
        : `Connect ${health.sourceName} to read the health categories you authorise.`);
  const liveRefreshStarted = useRef(false);
  const loading = !health.localHydrated;
  const refreshing = health.metrics.some((metric) => metric.queryState === 'QUERYING');
  const [favorites, setFavorites] = useState<string[]>([]);
  const favoritesKey = authSession ? `@fiteatsy/health-favorites:${authSession.accountId}` : null;

  const rows = useMemo(() => health.metrics
    .filter((metric) => metric.supported && metricPresentation[metric.definition.metricKey])
    .sort((left, right) => {
      const leftSection = metricPresentation[left.definition.metricKey].section;
      const rightSection = metricPresentation[right.definition.metricKey].section;
      return sectionOrder.indexOf(leftSection) - sectionOrder.indexOf(rightSection);
    }), [health.metrics]);
  const orderedRows = useMemo(() => [...rows].sort((left, right) => {
    const sectionDifference = sectionOrder.indexOf(metricPresentation[left.definition.metricKey].section)
      - sectionOrder.indexOf(metricPresentation[right.definition.metricKey].section);
    if (sectionDifference) return sectionDifference;
    const leftFavorite = favorites.includes(left.definition.metricKey) ? 1 : 0;
    const rightFavorite = favorites.includes(right.definition.metricKey) ? 1 : 0;
    return rightFavorite - leftFavorite;
  }), [favorites, rows]);

  useEffect(() => {
    if (!favoritesKey) return;
    void AsyncStorage.getItem(favoritesKey).then((stored) => {
      if (!stored) return;
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) setFavorites(parsed.filter((item): item is string => typeof item === 'string'));
      } catch { /* Ignore malformed preference data without affecting health records. */ }
    }).catch(() => undefined);
  }, [favoritesKey]);

  const toggleFavorite = useCallback((metricKey: string) => {
    setFavorites((current) => {
      const next = current.includes(metricKey) ? current.filter((item) => item !== metricKey) : [...current, metricKey];
      if (favoritesKey) void AsyncStorage.setItem(favoritesKey, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, [favoritesKey]);

  const refresh = useCallback(() => {
    void health.syncLocalMetrics({ liveOnly: true });
  }, [health]);

  const syncWithHealthProvider = useCallback(() => {
    void health.requestAccess();
  }, [health]);

  const openHealthConnectStore = useCallback(() => {
    const marketUrl = 'market://details?id=com.google.android.apps.healthdata';
    const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
    void Linking.openURL(marketUrl).catch(() => Linking.openURL(webUrl)).catch(() => undefined);
  }, []);

  const handleAndroidProviderAction = useCallback(() => {
    if (androidHealthConnectGuidance?.action === 'STORE') {
      openHealthConnectStore();
      return;
    }
    if (androidHealthConnectGuidance?.action === 'RECHECK') void healthConnectProvider.refresh();
  }, [androidHealthConnectGuidance?.action, healthConnectProvider, openHealthConnectStore]);

  const finishOnboarding = useCallback(() => {
    setWearableSetupCompleted(true);
    if (onboarding) setOnboarding({ ...onboarding, wearablePreference: connected ? 'sync' : 'later' });
    navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  }, [connected, navigation, onboarding, setOnboarding, setWearableSetupCompleted]);

  const updatedAt = health.lifecycle.lastHealthReadAtISO
    ? new Date(health.lifecycle.lastHealthReadAtISO).toLocaleString()
    : null;

  useEffect(() => {
    if (!connected || !health.localHydrated || liveRefreshStarted.current) return;
    liveRefreshStarted.current = true;
    void health.syncLocalMetrics({ liveOnly: true });
  }, [connected, health]);

  return (
    <Screen
      scroll
      contentStyle={styles.content}
      refreshControl={connected && !androidHealthConnectGuidance ? <RefreshControl refreshing={refreshing} onRefresh={refresh} /> : undefined}
    >
      <View style={styles.header}>
        <AppBackButton iconOnly={false} />
        <View style={styles.headingCopy}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Health Data</Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>{sourceSubtitle}</Text>
        </View>
      </View>

      <View style={[styles.notice, { backgroundColor: palette.card }]}>
        <View style={styles.healthIcon}>
          <Ionicons name={Platform.OS === 'ios' ? 'heart' : 'fitness'} size={20} color={Platform.OS === 'ios' ? '#FF2D55' : '#32D74B'} />
        </View>
        <View style={styles.noticeCopy}>
          <Text style={[styles.noticeTitle, { color: palette.textPrimary }]}>{health.sourceName}</Text>
          <Text style={[styles.noticeText, { color: palette.textSecondary }]}>Read-only data from this {Platform.OS === 'ios' ? 'iPhone' : 'device'}</Text>
        </View>
        <Ionicons name={connected && !androidHealthConnectGuidance ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={connected && !androidHealthConnectGuidance ? palette.success : palette.textMuted} />
      </View>

      {androidHealthConnectGuidance?.actionLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={androidHealthConnectGuidance.actionLabel}
          onPress={handleAndroidProviderAction}
          style={({ pressed }) => [styles.syncButton, { backgroundColor: palette.blue, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name={androidHealthConnectGuidance.action === 'STORE' ? 'download-outline' : 'refresh-outline'} size={20} color="#FFFFFF" />
          <Text style={styles.refreshText}>{androidHealthConnectGuidance.actionLabel}</Text>
        </Pressable>
      ) : !androidHealthConnectGuidance ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sync with ${health.sourceName}`}
          accessibilityHint={`Requests permission to read supported health data from ${health.sourceName}, then starts syncing it.`}
          disabled={refreshing}
          onPress={syncWithHealthProvider}
          style={({ pressed }) => [styles.syncButton, { backgroundColor: palette.blue, opacity: pressed || refreshing ? 0.7 : 1 }]}
        >
          {refreshing ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="sync" size={20} color="#FFFFFF" />}
          <Text style={styles.refreshText}>{refreshing ? 'Syncing…' : 'Sync'}</Text>
        </Pressable>
      ) : null}

      {androidHealthConnectGuidance || !connected ? (
        <View style={[styles.connectCard, { backgroundColor: palette.card, borderColor: palette.stroke }]}>
          <View style={[styles.connectIcon, { backgroundColor: palette.blueSoft }]}>
            <Ionicons name={Platform.OS === 'ios' ? 'heart' : 'fitness'} size={30} color={palette.blue} />
          </View>
          <Text style={[styles.connectTitle, { color: palette.textPrimary }]}>{androidHealthConnectGuidance?.title ?? `${health.sourceName} is not connected`}</Text>
          <Text style={[styles.connectBody, { color: palette.textSecondary }]}>{androidHealthConnectGuidance?.body ?? 'Tap Sync to choose the health records you want to share. Fiteatsy only requests read access.'}</Text>
          {!androidHealthConnectGuidance && health.message ? <Text style={[styles.connectError, { color: palette.textSecondary }]}>{health.message}</Text> : null}
        </View>
      ) : loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={palette.blue} size="large" />
          <Text style={[styles.stateText, { color: palette.textSecondary }]}>Restoring saved health data…</Text>
        </View>
      ) : (
        <>
          <View style={styles.list}>
            {orderedRows.map((metric) => {
              const presentation = metricPresentation[metric.definition.metricKey];
              const status = statusLabel(metric);
              const favorite = favorites.includes(metric.definition.metricKey);
              return (
                  <Pressable key={metric.definition.metricKey} accessibilityRole="button" accessibilityLabel={`Open ${metric.definition.displayName} details`} onPress={() => navigation.navigate('HealthMetricDetail', { metricKey: metric.definition.metricKey })} style={({ pressed }) => [styles.metricCard, { backgroundColor: palette.card, opacity: pressed ? 0.76 : 1 }]}>
                    <View style={styles.metricTopRow}>
                      <View style={styles.metricIdentity}>
                        <Ionicons name={presentation.icon} size={20} color={presentation.accent} />
                        <Text style={[styles.metricLabel, { color: presentation.accent }]}>{metric.definition.displayName}</Text>
                      </View>
                      <View style={styles.cardActions}>
                        <Pressable accessibilityRole="button" accessibilityLabel={`${favorite ? 'Remove' : 'Add'} ${metric.definition.displayName} ${favorite ? 'from' : 'to'} favourites`} hitSlop={10} onPress={(event) => { event.stopPropagation(); toggleFavorite(metric.definition.metricKey); }}>
                          <Ionicons name={favorite ? 'star' : 'star-outline'} size={20} color={favorite ? '#FFD60A' : palette.textMuted} />
                        </Pressable>
                        <Ionicons name="chevron-forward" size={18} color={palette.textMuted} />
                      </View>
                    </View>
                    <Text style={[styles.metricValue, { color: palette.textPrimary }]}>{formatValue(metric)}</Text>
                    <View style={styles.metricFooter}>
                      <Text style={[styles.period, { color: palette.textSecondary }]}>{presentation.period}</Text>
                      <Text style={[styles.status, { color: status === 'available locally' ? palette.success : palette.textMuted }]}>{status}</Text>
                    </View>
                    {Platform.OS !== 'android' && metric.observation?.sourceMetadata?.sourceApplication ? (
                      <Text style={[styles.source, { color: palette.textMuted }]}>Source: {metric.observation.sourceMetadata.sourceApplication}</Text>
                    ) : null}
                  </Pressable>
              );
            })}
          </View>
          <View style={styles.relatedRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Open cycle health" onPress={() => navigation.navigate('Cycle')} style={({ pressed }) => [styles.relatedButton, { backgroundColor: palette.card, borderColor: palette.stroke, opacity: pressed ? 0.76 : 1 }]}>
              <Ionicons name="calendar-outline" size={20} color={palette.pink} />
              <Text style={[styles.relatedText, { color: palette.textPrimary }]}>Cycle health</Text>
              <Ionicons name="chevron-forward" size={16} color={palette.textMuted} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Log hydration" onPress={() => navigation.navigate('HydrationSession')} style={({ pressed }) => [styles.relatedButton, { backgroundColor: palette.card, borderColor: palette.stroke, opacity: pressed ? 0.76 : 1 }]}>
              <Ionicons name="water-outline" size={20} color="#32D74B" />
              <Text style={[styles.relatedText, { color: palette.textPrimary }]}>Log hydration</Text>
              <Ionicons name="chevron-forward" size={16} color={palette.textMuted} />
            </Pressable>
          </View>
        </>
      )}

      {connected && !androidHealthConnectGuidance ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh health data"
          disabled={loading || refreshing}
          onPress={refresh}
          style={({ pressed }) => [styles.refreshButton, { backgroundColor: palette.blue, opacity: pressed || refreshing ? 0.7 : 1 }]}
        >
          {refreshing ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="refresh" size={20} color="#FFFFFF" />}
          <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh Health Data'}</Text>
        </Pressable>
      ) : null}

      {updatedAt ? <Text style={[styles.updatedAt, { color: palette.textMuted }]}>Last read: {updatedAt}</Text> : null}
      <Text style={[styles.updatedAt, { color: palette.textMuted }]}>Last successful sync: {health.lifecycle.lastFullySyncedAtISO ? new Date(health.lifecycle.lastFullySyncedAtISO).toLocaleString() : 'Not synced yet'}</Text>
      {route.params?.entryContext === 'ONBOARDING' ? (
        <Pressable accessibilityRole="button" onPress={finishOnboarding} style={[styles.continueButton, { borderColor: palette.stroke }]}>
          <Text style={[styles.continueText, { color: palette.textPrimary }]}>{connected ? 'Continue' : 'Set Up Later'}</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  content: { paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headingCopy: { flex: 1 },
  title: typography.title,
  subtitle: { ...typography.subtext, marginTop: spacing.xxs },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg, padding: spacing.md, borderRadius: 16 },
  healthIcon: { width: 36, height: 36, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  noticeCopy: { flex: 1 },
  noticeTitle: { ...typography.label, fontWeight: '700' },
  noticeText: typography.bodySmall,
  centerState: { minHeight: 240, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  stateText: typography.bodySmall,
  connectCard: { marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, alignItems: 'center' },
  connectIcon: { width: 60, height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  connectTitle: { ...typography.cardTitle, marginTop: spacing.md, textAlign: 'center' },
  connectBody: { ...typography.bodySmall, marginTop: spacing.xs, textAlign: 'center' },
  syncButton: { minHeight: 52, marginTop: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  connectError: { ...typography.bodySmall, marginTop: spacing.sm, textAlign: 'center' },
  list: { marginTop: spacing.xl, gap: 12 },
  metricCard: { minHeight: 154, padding: 20, borderRadius: 22 },
  metricTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  metricIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  relatedRow: { marginTop: spacing.md, flexDirection: 'row', gap: spacing.sm },
  relatedButton: { flex: 1, minHeight: 52, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  relatedText: { ...typography.label, flex: 1 },
  metricLabel: { ...typography.label, fontWeight: '700' },
  status: { ...typography.badge, textTransform: 'capitalize' },
  metricValue: { ...typography.metric, fontSize: 34, lineHeight: 42, marginTop: spacing.lg },
  metricFooter: { marginTop: spacing.xs, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  period: typography.subtext,
  source: { ...typography.subtext, marginTop: spacing.xxs },
  refreshButton: { minHeight: 52, marginTop: spacing.lg, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  refreshText: { ...typography.button, color: '#FFFFFF' },
  updatedAt: { ...typography.subtext, marginTop: spacing.sm, textAlign: 'center' },
  continueButton: { minHeight: 52, marginTop: spacing.lg, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  continueText: typography.button
});
