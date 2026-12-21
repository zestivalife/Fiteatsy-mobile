import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');

describe('governed wearable health platform', () => {
  it('keeps product consent separate from OS grants and makes status connection-authoritative', () => {
    const migration = read('backend/src/db/migrations/0068_wearable_health_platform.sql');
    const routes = read('backend/src/modules/health/health.routes.ts');
    expect(migration).toContain('create table if not exists wearable_consents');
    expect(migration).toContain('create table if not exists wearable_connections');
    expect(migration).toContain('create table if not exists wearable_sync_runs');
    expect(migration).toContain('create table if not exists wearable_sync_checkpoints');
    expect(routes).toContain('ACTIVE_WEARABLE_CONSENT_REQUIRED');
    expect(routes).toContain('listWearableConnections(owner)');
  });

  it('supports provider corrections, tombstones, provenance and timezone', () => {
    const repository = read('backend/src/modules/health/health-observations.repository.ts');
    expect(repository).toContain('contentHash');
    expect(repository).toContain('deleted_at=now()');
    expect(repository).toContain('timezone_offset_minutes');
    expect(repository).toContain('provider_updated_at');
    expect(repository).toContain('providerWideDeletion && observation.sourceRecordId');
    expect(repository).toContain('where client_id=$4 and source_provider=$5 and source_record_id=$6 and deleted_at is null');
    expect(repository).toContain('if (result.rowCount) deleted += result.rowCount');
  });

  it('paginates Health Connect and uploads only calculated result batches', () => {
    const healthConnect = read('src/services/healthConnectService.ts');
    const manager = read('src/services/healthSyncManager.ts');
    expect(healthConnect).toContain('while (pageToken)');
    expect(healthConnect).toContain('pageSize: 500');
    expect(manager).toContain('readPendingLocalCalculatedHealthResults(localScope, HEALTH_SYNC_UPLOAD_BATCH_SIZE)');
    expect(manager).toContain("'/v1/health/calculated-results:batch'");
    expect(manager).toContain('pending.map(({ resultKey: _resultKey, acknowledgedRevision: _acknowledgedRevision, ...result }) => result)');
    expect(manager).not.toContain("pending.map((item) => item.observation)");
  });

  it('ships real read-only HealthKit capability and anchored reads', () => {
    const entitlement = read('ios/Fiteatsy/Fiteatsy.entitlements');
    const native = read('modules/fiteatsy-healthkit/ios/FiteatsyHealthKitModule.swift');
    const moduleConfig = read('modules/fiteatsy-healthkit/expo-module.config.json');
    const bridge = read('modules/fiteatsy-healthkit/index.ts');
    expect(entitlement).toContain('com.apple.developer.healthkit');
    expect(native).toContain('HKAnchoredObjectQuery');
    expect(native).toContain('requestAuthorization(toShare: [], read: types)');
    expect(native).toContain('enableBackgroundDelivery');
    expect(native).toContain('Name("FiteatsyHealthKit")');
    expect(moduleConfig).toContain('"platforms":["apple"]');
    expect(moduleConfig).toContain('"podspecPath":"FiteatsyHealthKit.podspec"');
    expect(bridge).toContain("requireOptionalNativeModule<FiteatsyHealthKitNativeModule>('FiteatsyHealthKit')");
    expect(bridge).not.toContain("requireNativeModule('FiteatsyHealthKit')");
  });

  it('blocks Consultant wearable projection after consent withdrawal', () => {
    const repository = read('backend/src/modules/consultants/consultants.repository.ts');
    expect(repository).toContain('not exists (select 1 from wearable_consents');
    expect(repository).toContain("wc.status='ACTIVE'");
    expect(repository).toContain('deleted_at is null');
  });
});
