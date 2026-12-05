import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen } from '../../components/Screen';
import { ProfileHeader, ProfileSection } from '../../components/ProfileUi';
import { useHealthConnectProviderAvailability } from '../../hooks/useHealthConnectProviderAvailability';
import { RootStackParamList } from '../../navigation/types';
import { useAppContext } from '../../state/AppContext';
import { useCanonicalHealthSyncCoordinator } from '../../services/canonicalHealthSyncCoordinator';
import { getThemeColors, spacing, typography } from '../../design/tokens';
import { healthConnectProviderGuidance } from '../../utils/healthConnectProviderPresentation';

type Props = NativeStackScreenProps<RootStackParamList, 'ConnectedHealth'>;

export const ConnectedHealthScreen = ({ navigation }: Props) => {
  const { themeMode } = useAppContext();
  const palette = getThemeColors(themeMode);
  const health = useCanonicalHealthSyncCoordinator();
  const healthConnectProvider = useHealthConnectProviderAvailability();
  const provider = Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect';
  const connected = health.providerState === 'CONNECTED';
  const androidGuidance = Platform.OS === 'android'
    ? healthConnectProviderGuidance(healthConnectProvider.availability === 'NOT_APPLICABLE' ? 'CHECK_FAILED' : healthConnectProvider.availability)
    : null;
  const openHealthConnectStore = () => {
    const marketUrl = 'market://details?id=com.google.android.apps.healthdata';
    const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
    void Linking.openURL(marketUrl).catch(() => Linking.openURL(webUrl)).catch(() => undefined);
  };
  const handlePrimaryAction = () => {
    if (androidGuidance?.action === 'STORE') {
      openHealthConnectStore();
      return;
    }
    if (androidGuidance?.action === 'RECHECK') {
      void healthConnectProvider.refresh();
      return;
    }
    navigation.navigate('HealthData', { entryContext: 'SETTINGS' });
  };
  const actionLabel = androidGuidance?.actionLabel ?? (connected ? 'Manage Permissions & Sync' : `Connect ${provider}`);
  const statusText = androidGuidance ? androidGuidance.title : connected ? '● Connected' : '● Not connected';
  const statusColor = androidGuidance ? palette.warning : connected ? '#2FD36B' : '#FF453A';

  return <Screen scroll>
    <ProfileHeader navigation={navigation} title="Connected Health" />
    <Text style={[styles.intro, { color: palette.textMuted }]}>Manage the health platform available on this device and its read permissions.</Text>
    <ProfileSection>
      <View style={styles.hero}>
        <View style={styles.provider}>
          <View style={[styles.icon, { backgroundColor: Platform.OS === 'ios' ? '#FF375F' : '#35B878' }]}>
            <Ionicons name="heart" size={22} color="#fff" />
          </View>
          <View style={styles.providerCopy}>
            <Text style={[styles.name, { color: palette.textPrimary }]}>{provider}</Text>
            <Text style={[styles.meta, { color: palette.textMuted }]}>{androidGuidance?.body ?? `${health.availableMetricCount} metrics available`}</Text>
          </View>
        </View>
        <Text style={[styles.status, { color: statusColor }]}>{statusText}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} style={styles.primary} onPress={handlePrimaryAction}>
        <Text style={styles.primaryText}>{actionLabel}</Text>
      </Pressable>
    </ProfileSection>
    <View style={[styles.notice, { borderColor: palette.stroke }]}>
      <Ionicons name="information-circle-outline" size={17} color={palette.blue} />
      <Text style={[styles.meta, { color: palette.textMuted, flex: 1 }]}>
        {androidGuidance ? 'Returning to Fiteatsy rechecks Health Connect automatically. No health data is read until access is granted.' : 'Fiteatsy reads only health metrics you authorise. Availability depends on this device and operating system.'}
      </Text>
    </View>
  </Screen>;
};

const styles = StyleSheet.create({
  intro: { ...typography.body, marginBottom: spacing.lg },
  hero: { padding: spacing.md, gap: 16 },
  provider: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  providerCopy: { flex: 1 },
  icon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  name: { ...typography.bodyStrong, fontSize: 16 },
  meta: { ...typography.caption },
  status: { ...typography.caption },
  primary: { margin: spacing.md, minHeight: 48, borderRadius: 12, backgroundColor: '#1689F8', alignItems: 'center', justifyContent: 'center' },
  primaryText: { ...typography.button, color: '#fff' },
  notice: { borderWidth: 1, borderRadius: 14, padding: 14, flexDirection: 'row', gap: 10 }
});
