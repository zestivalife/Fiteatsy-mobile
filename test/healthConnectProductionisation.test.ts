import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('Health Connect D2 production contracts', () => {
  const service = read('src/services/healthConnectService.ts');

  it('declares the canonical Health Connect permission rationale activity contract', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    const expectedReadPermissions = [
      'READ_ACTIVE_CALORIES_BURNED',
      'READ_DISTANCE',
      'READ_EXERCISE',
      'READ_HEALTH_DATA_HISTORY',
      'READ_HEALTH_DATA_IN_BACKGROUND',
      'READ_HEART_RATE',
      'READ_HEART_RATE_VARIABILITY',
      'READ_HYDRATION',
      'READ_OXYGEN_SATURATION',
      'READ_RESPIRATORY_RATE',
      'READ_SLEEP',
      'READ_STEPS',
      'READ_WEIGHT'
    ];
    const declaredHealthPermissions = Array.from(
      manifest.matchAll(/android\.permission\.health\.([A-Z_]+)/g),
      (match) => match[1]
    ).sort();

    expect(manifest.match(/androidx\.health\.ACTION_SHOW_PERMISSIONS_RATIONALE/g)).toHaveLength(1);
    expect(manifest).toContain('android:name=".MainActivity"');
    expect(manifest).toContain('android:name="ViewPermissionUsageActivity"');
    expect(manifest).toContain('android.permission.START_VIEW_PERMISSION_USAGE');
    expect(manifest).toContain('android.intent.category.HEALTH_PERMISSIONS');
    expect(declaredHealthPermissions).toEqual(expectedReadPermissions);
    expect(new Set(declaredHealthPermissions).size).toBe(declaredHealthPermissions.length);
    expect(manifest).not.toMatch(/android\.permission\.health\.WRITE_/);
  });

  it('keeps sequencing in the platform adapter without a second UI state machine', () => {
    const adapter = read('src/services/healthPlatformAdapter.ts');
    expect(adapter).toContain('let healthConnectOperation: Promise<unknown> | null = null');
    expect(adapter).toContain('health_connect_operation_in_progress');
    expect(service).not.toContain('runHealthConnectOperation');
    expect(fs.existsSync(path.join(root,'src/services/healthConnectOperationCoordinator.ts'))).toBe(false);
  });

  it('uses the library-owned Expo lifecycle delegate without duplicate MainActivity registration', () => {
    const appConfig = read('app.json');
    const mainActivity = read(
      'android/app/src/main/java/com/fiteatsy/health/MainActivity.kt'
    );
    const dependency = JSON.parse(read('package.json')).dependencies['react-native-health-connect'];
    expect(dependency).toBe('4.1.3');
    expect(appConfig).toContain('"react-native-health-connect"');
    expect(appConfig).not.toContain('./plugins/withHealthConnectPermissionDelegate');
    expect(fs.existsSync(path.join(root, 'plugins/withHealthConnectPermissionDelegate.js'))).toBe(false);
    expect(mainActivity).not.toContain('HealthConnectPermissionDelegate');
  });

  it('uses real Health Connect record identities and preserves provenance', () => {
    expect(service).toContain("record?.metadata?.id?.trim()");
    expect(service).toContain('sourceApplication: record?.metadata?.dataOrigin');
    expect(service).toContain('recordingMethod: record?.metadata?.recordingMethod');
    expect(service).not.toContain('health_connect:${metricType}:${measuredAtISO}:${rounded}:${unit}');
  });

  it('does not fabricate calories, focus, hydration, or breathing', () => {
    expect(service).toContain("'ActiveCaloriesBurned'");
    expect(service).not.toContain('workoutMinutes * 6');
    expect(service).not.toContain('stepCount / 120');
    expect(service).toContain('record.volume.inMilliliters');
    expect(service).toContain('hydrationMl == null ? null');
    expect(service).toContain('focusMinutes: null');
    expect(service).toContain('breathingMinutes: null');
  });

  it('does not silently convert native read failures into missing data', () => {
    expect(service).toContain('health_connect_read_failed_${recordType}');
    expect(service).toContain("connectedMetrics[metric] = 'read_failed'");
    expect(service).toContain('failedMetrics.push(metric)');
  });

  it('keeps permission requests separate from routine sync reads', () => {
    const syncStart = service.indexOf('const syncFromHealthConnectInternal');
    const syncEnd = service.indexOf('export const syncFromHealthConnect', syncStart);
    const sync = service.slice(syncStart, syncEnd);
    expect(sync).not.toContain('requestPermission(');
    expect(sync).toContain('getGrantedPermissions()');
  });

  it('bounds native calls and requires an explicit user sync action', () => {
    const screen = read('src/screens/sync/CanonicalHealthDataSyncScreen.tsx');
    const coordinator = read('src/services/canonicalHealthSyncCoordinator.ts');
    const home = read('src/screens/home/HomeScreen.tsx');
    expect(service).toContain('HEALTH_CONNECT_OPERATION_TIMEOUT_MS = 30_000');
    expect(service).toContain('withHealthConnectTimeout');
    const adapter = read('src/services/healthPlatformAdapter.ts');
    expect(adapter).toContain('serializeHealthConnect(() =>');
    expect(adapter).toContain('syncFromHealthConnect(checkpoints.__changes__');
    expect(adapter).toContain('forceBackfill: options?.forceBackfill');
    expect(screen).not.toContain('getSdkStatus');
    expect(coordinator).toContain('runHealthSync(adapter.appId');
    expect(coordinator).toContain('acceptWearableConsent(adapter.platform, requested)');
    expect(screen).not.toContain('route.params?.autoSync');
    expect(coordinator).toMatch(/requestAccess[\s\S]*if \(inFlight\.current\) return/);
    expect(home).toContain("navigation.navigate('HealthData', { entryContext: 'HOME' })");
    expect(home).not.toContain('resolveHealthSyncRoute');
    expect(home).not.toContain("navigation.navigate('SyncWearable', { autoSync: true })");
  });

  it('settles failures into retryable UI instead of unlocked insights', () => {
    const coordinator = read('src/services/canonicalHealthSyncCoordinator.ts');
    expect(coordinator).toContain("setProviderState(available ? 'ERROR' : 'UNAVAILABLE')");
    expect(coordinator).toContain("setUploadState('ERROR')");
    expect(coordinator).toContain('inFlight.current = false');
  });
});
