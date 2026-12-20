import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppBackButton } from '../../components/AppBackButton';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { getThemeColors, spacing, typography } from '../../design/tokens';
import type { RootStackParamList } from '../../navigation/types';
import { getCareEvidence, type CareEvidence } from '../../services/careService';
import { ApiClientError } from '../../services/apiClient';
import { useAppContext } from '../../state/AppContext';

type Props = NativeStackScreenProps<RootStackParamList, 'CareEvidenceDetail'>;

const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not reported';

export const CareEvidenceDetailScreen = ({ navigation, route }: Props) => {
  const { themeMode } = useAppContext();
  const palette = getThemeColors(themeMode);
  const [evidence, setEvidence] = useState<CareEvidence | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try { setEvidence((await getCareEvidence(route.params.evidenceId)).item); }
    catch (loadError) { setError(loadError instanceof ApiClientError ? loadError.message : 'This Care evidence is unavailable.'); }
    finally { setLoading(false); }
  }, [route.params.evidenceId]);

  useEffect(() => { void load(); }, [load]);

  return <Screen scroll contentStyle={styles.screen}>
    <View style={styles.header}><AppBackButton onPress={() => navigation.goBack()} /><Text style={[styles.headerTitle, { color: palette.textPrimary }]}>Evidence details</Text><View style={styles.headerSlot} /></View>
    {loading ? <View style={styles.loading}><ActivityIndicator color="#A9F75A" /></View> : null}
    {error ? <Card><Text style={[styles.errorTitle, { color: palette.textPrimary }]}>Evidence unavailable</Text><Text style={[styles.body, { color: palette.textSecondary }]}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.actionText}>Try again</Text></Pressable></Card> : null}
    {evidence ? <>
      <Card style={styles.hero}><View style={styles.icon}><Ionicons name="document-text-outline" size={24} color="#A9F75A" /></View><Text style={[styles.title, { color: palette.textPrimary }]}>{evidence.title}</Text><Text style={[styles.body, { color: palette.textSecondary }]}>{evidence.summary}</Text></Card>
      <Card><Detail label="Recorded" value={dateTime(evidence.occurredAtISO)} palette={palette} /><Detail label="Health day" value={evidence.healthDay ?? 'Not reported'} palette={palette} /><Detail label="Source" value={evidence.source} palette={palette} /><Detail label="Reference type" value={evidence.kind.replace(/_/g, ' ')} palette={palette} /></Card>
      <Card style={styles.shareCard}><Text style={[styles.shareTitle, { color: palette.textPrimary }]}>Share this reference</Text><Text style={[styles.body, { color: palette.textSecondary }]}>This attaches a compact evidence reference only. It does not create, calculate, or copy new health information.</Text><Pressable style={styles.shareButton} onPress={() => navigation.navigate('CareMessages', { evidenceIds: [evidence.id] })} accessibilityRole="button"><Ionicons name="chatbubble-ellipses-outline" size={18} color="#172010" /><Text style={styles.shareButtonText}>Message a professional</Text></Pressable></Card>
    </> : null}
  </Screen>;
};

const Detail = ({ label, value, palette }: { label: string; value: string; palette: ReturnType<typeof getThemeColors> }) => <View style={[styles.detail, { borderTopColor: palette.stroke }]}><Text style={[styles.detailLabel, { color: palette.textMuted }]}>{label}</Text><Text style={[styles.detailValue, { color: palette.textPrimary }]}>{value}</Text></View>;

const styles = StyleSheet.create({
  screen: { paddingBottom: 64, gap: spacing.md }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, headerTitle: { ...typography.sectionTitle }, headerSlot: { width: 44 }, loading: { minHeight: 220, alignItems: 'center', justifyContent: 'center' }, hero: { gap: spacing.sm, borderColor: '#A9F75A' }, icon: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(169,247,90,0.12)', alignItems: 'center', justifyContent: 'center' }, title: { ...typography.title }, body: { ...typography.body }, errorTitle: { ...typography.sectionTitle }, actionText: { ...typography.bodyStrong, color: '#A9F75A', marginTop: spacing.sm }, detail: { gap: 4, borderTopWidth: 1, paddingTop: spacing.sm, marginTop: spacing.sm }, detailLabel: { ...typography.caption }, detailValue: { ...typography.bodyStrong, textTransform: 'capitalize' }, shareCard: { gap: spacing.sm }, shareTitle: { ...typography.sectionTitle }, shareButton: { minHeight: 46, borderRadius: 23, backgroundColor: '#A9F75A', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.md }, shareButtonText: { ...typography.bodyStrong, color: '#172010' }
});
