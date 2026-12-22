const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStorage.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { mockStorage.delete(key); }),
    multiSet: jest.fn(async (entries: [string, string][]) => {
      entries.forEach(([key, value]) => mockStorage.set(key, value));
    }),
    multiRemove: jest.fn(async (keys: string[]) => { keys.forEach((key) => mockStorage.delete(key)); })
  }
}));

import { acknowledgeLocalCalculatedHealthResults, acknowledgeLocalObservations, countPendingLegacyLocalObservations, countPendingLocalObservations, markLocalHealthProviderConnected,
  persistLocalHealthPresentationObservations, persistLocalSyncBatch, readLocalHealthObservations,
  readLocalHealthPresentationObservations, readLocalHealthProviderConnected,
  readLocalSyncCursors, readPendingLocalObservations, persistLocalCanonicalHealthSnapshot,
  readLocalCanonicalHealthSnapshot, recomputeLocalHealthAggregates, readLocalHealthAggregates,
  ensureLocalHealthAggregatesCurrent, performApprovedStaleHealthQueueCleanup,
  discardObsoletePendingActivityUploads,
  readLocalHealthBootstrapSnapshot, readPendingLocalCalculatedHealthResults,
  stageLocalCalculatedHealthResults } from '../src/services/healthSyncLocalStore';
import { calculateCanonicalHealthIntelligence } from '../src/services/localHealthIntelligence';
import {
  HEALTH_STORAGE_NATIVE_WRITE_MAX_BYTES,
  HEALTH_STORAGE_NATIVE_WRITE_MAX_ENTRIES,
  migrateLegacyHealthStorage
} from '../src/services/healthSyncShardedStore';
import type { CanonicalDailyAggregate } from '@fiteatsy/health-intelligence';

const observation = (value: number, deleted = false, recordId = 'record-1') => ({
  metricType: 'steps', value, unit: deleted ? 'deleted' : 'count',
  measuredAtISO: '2026-09-13T00:00:00.000Z', sourceProvider: 'apple_health',
  sourceRecordId: recordId, syncKey: `apple_health:steps:source:${recordId}`, deleted
});

describe('durable local health sync store', () => {
  beforeEach(() => mockStorage.clear());

  it('atomically preserves normalized records and cursors before acknowledgement', async () => {
    await persistLocalSyncBatch('connection-1', [observation(100)], { steps: 'anchor-1' });
    expect(await readLocalSyncCursors('connection-1')).toEqual({ steps: 'anchor-1' });
    const pending = await readPendingLocalObservations('connection-1');
    expect(pending).toHaveLength(1);
    await acknowledgeLocalObservations('connection-1', [pending[0].recordKey]);
    expect(await readPendingLocalObservations('connection-1')).toEqual([]);
  });

  it('does not requeue an unchanged acknowledged source record', async () => {
    await persistLocalSyncBatch('connection-1', [observation(100)], { steps: 'anchor-1' });
    const [pending] = await readPendingLocalObservations('connection-1');
    await acknowledgeLocalObservations('connection-1', [pending.recordKey]);
    await persistLocalSyncBatch('connection-1', [observation(100)], { steps: 'anchor-2' });
    expect(await readPendingLocalObservations('connection-1')).toEqual([]);
    expect(await readLocalSyncCursors('connection-1')).toEqual({ steps: 'anchor-2' });
  });

  it('discards only obsolete pending Activity uploads while retaining complete local history',async()=>{
    const scope='account:user-1:apple-health';
    await persistLocalSyncBatch(scope,[observation(100,false,'uploaded')],{steps:'anchor-1'});
    const uploaded=await readPendingLocalObservations(scope);
    await acknowledgeLocalObservations(scope,uploaded.map(item=>item.recordKey));
    await persistLocalSyncBatch(scope,[observation(200,false,'pending')],{steps:'anchor-2'});
    expect(await discardObsoletePendingActivityUploads(scope)).toBe(1);
    expect(await readPendingLocalObservations(scope)).toEqual([]);
    // The compact projection retains the newest measurement, while the V3
    // history shards retain both records for recovery and recalculation.
    expect((await readLocalHealthObservations(scope)).map(item=>item.sourceRecordId)).toEqual(['pending']);
    const retainedIds = [...mockStorage.entries()]
      .filter(([key]) => key.includes('health-history-v3:') && !key.includes(':manifest:'))
      .flatMap(([, value]) => Object.values(JSON.parse(value) as Record<string, { sourceRecordId?: string }>))
      .map((item) => item.sourceRecordId)
      .sort();
    expect(retainedIds).toEqual(['pending', 'uploaded']);
  });

  it('requeues changed records and durably retains tombstones', async () => {
    await persistLocalSyncBatch('connection-1', [observation(100)], { steps: 'anchor-1' });
    const [pending] = await readPendingLocalObservations('connection-1');
    await acknowledgeLocalObservations('connection-1', [pending.recordKey]);
    await persistLocalSyncBatch('connection-1', [observation(0, true)], { steps: 'anchor-2' });
    expect((await readPendingLocalObservations('connection-1'))[0].observation.deleted).toBe(true);
  });

  it('serializes concurrent queue mutations without losing either observation', async () => {
    await Promise.all([
      persistLocalSyncBatch('connection-1', [observation(100, false, 'record-1')], { steps: 'anchor-1' }),
      persistLocalSyncBatch('connection-1', [observation(200, false, 'record-2')], { steps: 'anchor-2' })
    ]);
    const pending = await readPendingLocalObservations('connection-1');
    expect(pending.map((item) => item.observation.sourceRecordId).sort()).toEqual(['record-1', 'record-2']);
    expect(await readLocalSyncCursors('connection-1')).toEqual({ steps: 'anchor-2' });
  });

  it('hydrates account-scoped cached observations and pending upload state after restart', async () => {
    const scope = 'account:user-1:apple-health';
    await persistLocalSyncBatch(scope, [observation(100)], { steps: 'anchor-1' });
    expect(await readLocalHealthObservations(scope)).toEqual([observation(100)]);
    expect(await countPendingLegacyLocalObservations(scope)).toBe(1);
    expect(await countPendingLocalObservations(scope)).toBe(0);
    expect(await readLocalHealthObservations('account:user-2:apple-health')).toEqual([]);
  });

  it('durably queues only calculated daily results while retaining legacy raw observations locally', async () => {
    const scope = 'account:user-1:apple-health';
    await persistLocalSyncBatch(scope, [observation(100)], { steps: 'anchor-1' });
    const aggregates = await recomputeLocalHealthAggregates(scope, '2026-09-13T01:00:00.000Z', 0, Date.parse('2026-09-13T01:00:00.000Z'));
    await stageLocalCalculatedHealthResults(scope, aggregates, [], 0, '2026-09-13T01:00:00.000Z');
    const [pending] = await readPendingLocalCalculatedHealthResults(scope);
    expect(pending).toMatchObject({ metricType: 'steps', value: 100, availabilityStatus: 'AVAILABLE', resultRevision: 1 });
    expect(JSON.stringify(pending)).not.toContain('sourceRecordId');
    expect(JSON.stringify(pending)).not.toContain('apple_health:steps:source:record-1');
    expect(await countPendingLocalObservations(scope)).toBe(1);
    expect(await countPendingLegacyLocalObservations(scope)).toBe(1);
    await acknowledgeLocalCalculatedHealthResults(scope, [{ idempotencyKey: pending.idempotencyKey, resultRevision: pending.resultRevision }]);
    expect(await countPendingLocalObservations(scope)).toBe(0);
    expect(await readPendingLocalObservations(scope)).toHaveLength(1);
  });

  it('preserves the platform provider on daily statistics so Star Orb uploads pass validation', async () => {
    const scope = 'account:healthkit-statistics:apple-health';
    await persistLocalHealthPresentationObservations(scope, [{
      metricType: 'steps',
      value: 1151,
      unit: 'count',
      measuredAtISO: '2026-12-21T10:13:00.000Z',
      startAtISO: '2026-12-21T00:00:00.000Z',
      endAtISO: '2026-12-21T10:13:00.000Z',
      sourceProvider: 'apple_health',
      sourceRecordId: 'daily-total:steps:2026-12-21',
      syncKey: 'apple_health:daily-total:steps:2026-12-21',
      sourceMetadata: {
        measurementMethod: 'HEALTHKIT_DAILY_CUMULATIVE_STATISTIC'
      }
    }]);
    const aggregates = await recomputeLocalHealthAggregates(
      scope,
      '2026-12-21T10:14:00.000Z',
      330,
      Date.parse('2026-12-21T10:14:00.000Z')
    );
    expect(aggregates).toEqual(expect.arrayContaining([
      expect.objectContaining({ metricType: 'steps', sourceProvider: 'apple_health', sourcePriority: 600 })
    ]));
    await stageLocalCalculatedHealthResults(scope, aggregates, [], 330, '2026-12-21T10:14:00.000Z');
    expect(await readPendingLocalCalculatedHealthResults(scope)).toEqual(expect.arrayContaining([
      expect.objectContaining({ metricType: 'steps', sourceProvider: 'apple_health', value: 1151 })
    ]));
  });

  it('preserves Health Connect provider identity for calculated-result uploads', async () => {
    const scope = 'account:health-connect-statistics:health-connect';
    await persistLocalHealthPresentationObservations(scope, [{
      metricType: 'steps',
      value: 4439,
      unit: 'count',
      measuredAtISO: '2026-12-21T10:13:00.000Z',
      sourceProvider: 'health_connect',
      sourceRecordId: 'health-connect:steps:2026-12-21',
      syncKey: 'health_connect:steps:2026-12-21',
      sourceMetadata: { sourceApplication: 'com.google.android.apps.fitness' }
    }]);
    const aggregates = await recomputeLocalHealthAggregates(
      scope,
      '2026-12-21T10:14:00.000Z',
      330,
      Date.parse('2026-12-21T10:14:00.000Z')
    );
    expect(aggregates).toEqual(expect.arrayContaining([
      expect.objectContaining({ metricType: 'steps', sourceProvider: 'health_connect', sourcePriority: 300 })
    ]));
    await stageLocalCalculatedHealthResults(scope, aggregates, [], 330, '2026-12-21T10:14:00.000Z');
    expect(await readPendingLocalCalculatedHealthResults(scope)).toEqual(expect.arrayContaining([
      expect.objectContaining({ metricType: 'steps', sourceProvider: 'health_connect', value: 4439 })
    ]));
  });

  it('recovers an acknowledged invalid-provider result on restart without clearing history or reusing its idempotency key', async () => {
    const scope = 'account:recovery-after-rejection:apple-health';
    const baseAggregate: CanonicalDailyAggregate = {
      healthDay: '2026-12-21', metricType: 'steps', value: 1151, unit: 'count', method: 'DAILY_SUM',
      latest: 1151, average: 1151, minimum: 1151, maximum: 1151,
      sourceObservationIds: ['apple_health:daily-total:steps:2026-12-21'],
      sourceProvider: 'platform_aggregate', sourcePriority: 600, aggregateVersion: 'HEALTH_AGGREGATION_V2', lineageHash: 'legacy-lineage',
      latestMeasuredAtISO: '2026-12-21T10:13:00.000Z', calculatedAtISO: '2026-12-21T10:14:00.000Z',
      aggregateSource: 'HEALTHKIT_STATISTICS', rawLineageAvailable: false
    };
    await stageLocalCalculatedHealthResults(scope, [{ ...baseAggregate, sourceProvider: 'platform_aggregate' }], [], 330, '2026-12-21T10:14:00.000Z');
    const [rejected] = await readPendingLocalCalculatedHealthResults(scope);
    expect(rejected).toMatchObject({ sourceProvider: null, resultRevision: 1 });
    await acknowledgeLocalCalculatedHealthResults(scope, [{ idempotencyKey: rejected.idempotencyKey, resultRevision: rejected.resultRevision }]);

    await stageLocalCalculatedHealthResults(scope, [{ ...baseAggregate, sourceProvider: 'apple_health' }], [], 330, '2026-12-21T10:15:00.000Z');
    const [recovered] = await readPendingLocalCalculatedHealthResults(scope);
    expect(recovered).toMatchObject({ sourceProvider: 'apple_health', resultRevision: 2, acknowledgedRevision: 1 });
    expect(recovered.idempotencyKey).not.toBe(rejected.idempotencyKey);
    expect(await readPendingLocalCalculatedHealthResults(scope)).toHaveLength(1);
  });

  it('keeps a daily result available after one source observation is deleted and the remainder is recomputed', async () => {
    const scope = 'account:partial-delete:apple-health';
    await persistLocalSyncBatch(scope, [observation(100, false, 'record-1'), observation(200, false, 'record-2')], { steps: 'anchor-1' });
    let aggregates = await recomputeLocalHealthAggregates(scope, '2026-09-13T01:00:00.000Z', 0, Date.parse('2026-09-13T01:00:00.000Z'));
    await stageLocalCalculatedHealthResults(scope, aggregates, [], 0, '2026-09-13T01:00:00.000Z');
    await persistLocalSyncBatch(scope, [observation(0, true, 'record-1')], { steps: 'anchor-2' });
    aggregates = await recomputeLocalHealthAggregates(scope, '2026-09-13T02:00:00.000Z', 0, Date.parse('2026-09-13T02:00:00.000Z'));
    const pending = await stageLocalCalculatedHealthResults(scope, aggregates, [observation(0, true, 'record-1')], 0, '2026-09-13T02:00:00.000Z');
    expect(pending.find((result) => result.metricType === 'steps')).toMatchObject({ value: 200, availabilityStatus: 'AVAILABLE' });
  });

  it('invalidates a daily result only when all applicable source observations are deleted', async () => {
    const scope = 'account:complete-delete:apple-health';
    await persistLocalSyncBatch(scope, [observation(100)], { steps: 'anchor-1' });
    const aggregates = await recomputeLocalHealthAggregates(scope, '2026-09-13T01:00:00.000Z', 0, Date.parse('2026-09-13T01:00:00.000Z'));
    await stageLocalCalculatedHealthResults(scope, aggregates, [], 0, '2026-09-13T01:00:00.000Z');
    await persistLocalSyncBatch(scope, [observation(0, true)], { steps: 'anchor-2' });
    const pending = await stageLocalCalculatedHealthResults(scope, [], [observation(0, true)], 0, '2026-09-13T02:00:00.000Z');
    expect(pending.find((result) => result.metricType === 'steps')).toMatchObject({ value: null, availabilityStatus: 'UNAVAILABLE' });
  });

  it('does not invalidate a calculated result when a provider read is temporarily absent', async () => {
    const scope = 'account:temporary-absence:apple-health';
    await persistLocalSyncBatch(scope, [observation(100)], { steps: 'anchor-1' });
    const aggregates = await recomputeLocalHealthAggregates(scope, '2026-09-13T01:00:00.000Z', 0, Date.parse('2026-09-13T01:00:00.000Z'));
    await stageLocalCalculatedHealthResults(scope, aggregates, [], 0, '2026-09-13T01:00:00.000Z');
    const pending = await stageLocalCalculatedHealthResults(scope, [], [], 0, '2026-09-13T02:00:00.000Z');
    expect(pending.find((result) => result.metricType === 'steps')).toMatchObject({ value: 100, availabilityStatus: 'AVAILABLE' });
  });

  it('performs the approved cleanup once without deleting retained health history', async () => {
    const scope = 'account:user-cleanup:apple-health';
    const oldPending = observation(100, false, 'old-pending');
    const oldUploaded = observation(200, false, 'old-uploaded');
    const newPending = observation(300, false, 'new-pending');
    mockStorage.set(`@fiteatsy/health-sync-local-v2:${scope}`, JSON.stringify({
      records: {
        oldPending: { observation: oldPending, uploaded: false, updatedAtISO: '2026-11-13T10:34:45.000Z' },
        oldUploaded: { observation: oldUploaded, uploaded: true, updatedAtISO: '2026-11-13T10:34:45.000Z' },
        newPending: { observation: newPending, uploaded: false, updatedAtISO: '2026-11-13T10:35:01.000Z' }
      }
    }));
    await migrateLegacyHealthStorage(scope, 0);
    expect(await performApprovedStaleHealthQueueCleanup(scope)).toBe(1);
    expect((await readLocalHealthObservations(scope)).map((item) => item.sourceRecordId).sort())
      .toEqual(['new-pending']);
    const retainedIds = [...mockStorage.entries()]
      .filter(([key]) => key.includes('health-history-v3:') && !key.includes(':manifest:'))
      .flatMap(([, value]) => Object.values(JSON.parse(value) as Record<string, { sourceRecordId?: string }>))
      .map((item) => item.sourceRecordId)
      .sort();
    expect(retainedIds).toEqual(['new-pending', 'old-pending', 'old-uploaded']);
    expect(await performApprovedStaleHealthQueueCleanup(scope)).toBe(0);
  });

  it('hydrates a bounded startup projection without parsing the raw health store', async () => {
    const scope = 'account:user-1:apple-health';
    await persistLocalSyncBatch(scope, [observation(100)], { steps: 'anchor-1' });
    const storage = require('@react-native-async-storage/async-storage').default;
    storage.getItem.mockClear();
    const snapshot = await readLocalHealthBootstrapSnapshot(scope);
    expect(snapshot.pendingUploadCount).toBe(0);
    expect(storage.getItem).toHaveBeenCalledTimes(1);
    expect(storage.getItem.mock.calls[0][0]).toContain('health-sync-bootstrap');
  });

  it('imports only the compact V1 bootstrap and never parses the legacy raw history', async () => {
    const scope = 'account:user-legacy:apple-health';
    mockStorage.set(`@fiteatsy/health-sync-local-v1:${scope}`, 'intentionally-not-json');
    mockStorage.set(`@fiteatsy/health-sync-bootstrap-v1:${scope}`, JSON.stringify({
      pendingUploadCount: 0,
      providerConnected: true,
      aggregates: [],
      aggregatesDirty: false,
      lifecycle: { lastHealthReadAtISO: '2026-09-20T00:00:00.000Z' }
    }));
    const storage = require('@react-native-async-storage/async-storage').default;
    storage.getItem.mockClear();
    const snapshot = await readLocalHealthBootstrapSnapshot(scope);
    expect(snapshot.providerConnected).toBe(true);
    expect(snapshot.lifecycle.lastHealthReadAtISO).toBe('2026-09-20T00:00:00.000Z');
    expect(storage.getItem.mock.calls.map((call: [string]) => call[0]))
      .not.toContain(`@fiteatsy/health-sync-local-v1:${scope}`);
  });

  it('migrates a 100,000-observation V2 archive in bounded JSON units without mutating the archive', async () => {
    const scope = 'account:large-history:apple-health';
    const records = Object.fromEntries(Array.from({ length: 100_000 }, (_, index) => {
      const recordId = `record-${index}`;
      return [recordId, {
        observation: {
          ...observation(index + 1, false, recordId),
          measuredAtISO: `2026-09-${String((index % 28) + 1).padStart(2, '0')}T00:00:00.000Z`
        },
        uploaded: index % 3 === 0,
        updatedAtISO: '2026-10-01T00:00:00.000Z'
      }];
    }));
    const archive = JSON.stringify({ records, presentationRecords: {} });
    mockStorage.set(`@fiteatsy/health-sync-local-v2:${scope}`, archive);
    const originalParse = JSON.parse;
    const parsedLengths: number[] = [];
    const storage = require('@react-native-async-storage/async-storage').default;
    storage.multiSet.mockClear();
    JSON.parse = ((value: string) => {
      parsedLengths.push(value.length);
      return originalParse(value);
    }) as typeof JSON.parse;
    try {
      const manifest = await migrateLegacyHealthStorage(scope, 0);
      expect(manifest.state).toBe('COMMITTED');
      expect(manifest.records.valid).toBe(100_000);
      expect(await countPendingLegacyLocalObservations(scope)).toBe(66_666);
    } finally {
      JSON.parse = originalParse;
    }
    expect(mockStorage.get(`@fiteatsy/health-sync-local-v2:${scope}`)).toBe(archive);
    expect(parsedLengths.reduce((largest, length) => Math.max(largest, length), 0)).toBeLessThan(512 * 1024);
    const nativeWriteBatches = storage.multiSet.mock.calls.map((call: [[string, string][]]) => call[0]);
    expect(nativeWriteBatches.length).toBeGreaterThan(0);
    nativeWriteBatches.forEach((batch: [string, string][]) => {
      expect(batch.length).toBeLessThanOrEqual(HEALTH_STORAGE_NATIVE_WRITE_MAX_ENTRIES);
      expect(batch.reduce((bytes, [key, value]) => bytes + key.length + value.length, 0))
        .toBeLessThanOrEqual(HEALTH_STORAGE_NATIVE_WRITE_MAX_BYTES);
    });
  }, 120_000);

  it('resumes an interrupted migration without losing source-pending records', async () => {
    const scope = 'account:interrupted-history:apple-health';
    const records = Object.fromEntries(Array.from({ length: 1_200 }, (_, index) => {
      const recordId = `resume-${index}`;
      return [recordId, {
        observation: observation(index + 1, false, recordId),
        uploaded: false,
        updatedAtISO: '2026-10-01T00:00:00.000Z'
      }];
    }));
    const archive = JSON.stringify({ records });
    mockStorage.set(`@fiteatsy/health-sync-local-v2:${scope}`, archive);
    const storage = require('@react-native-async-storage/async-storage').default;
    const originalMultiSet = storage.multiSet.getMockImplementation();
    let interrupted = false;
    storage.multiSet.mockImplementation(async (entries: [string, string][]) => {
      if (!interrupted && entries.some(([key]) => key.includes('health-history-v3:') && !key.includes(':manifest:'))) {
        interrupted = true;
        throw new Error('simulated_interruption');
      }
      entries.forEach(([key, value]) => mockStorage.set(key, value));
    });
    try {
      await expect(migrateLegacyHealthStorage(scope, 0)).rejects.toThrow('simulated_interruption');
    } finally {
      storage.multiSet.mockImplementation(originalMultiSet);
    }
    const manifest = await migrateLegacyHealthStorage(scope, 0);
    expect(manifest.state).toBe('COMMITTED');
    expect(manifest.records.valid).toBe(1_200);
    expect(await countPendingLegacyLocalObservations(scope)).toBe(1_200);
    expect(mockStorage.get(`@fiteatsy/health-sync-local-v2:${scope}`)).toBe(archive);
  });

  it('keeps V3 inactive and retains the archive when a legacy record cannot be validated', async () => {
    const scope = 'account:invalid-history:apple-health';
    const archive = JSON.stringify({ records: { invalid: { observation: { metricType: 'steps' } } } });
    mockStorage.set(`@fiteatsy/health-sync-local-v2:${scope}`, archive);
    await expect(migrateLegacyHealthStorage(scope, 0)).rejects.toThrow('health_storage_migration_integrity_mismatch');
    expect(mockStorage.get(`@fiteatsy/health-sync-local-v2:${scope}`)).toBe(archive);
    expect(mockStorage.get(`@fiteatsy/health-sync-v3:active:${scope}`)).toBeUndefined();
  });

  it('persists provider connection independently from onboarding metadata', async () => {
    const scope = 'account:user-1:apple-health';
    expect(await readLocalHealthProviderConnected(scope)).toBe(false);
    await markLocalHealthProviderConnected(scope);
    expect(await readLocalHealthProviderConnected(scope)).toBe(true);
    expect(await readLocalHealthProviderConnected('account:user-2:apple-health')).toBe(false);
  });

  it('persists presentation totals separately from uploadable source observations', async () => {
    const scope = 'account:user-1:apple-health';
    const total = { ...observation(750), sourceRecordId: 'daily-total', syncKey: 'steps:2026-09-13:total' };
    await persistLocalHealthPresentationObservations(scope, [total]);
    expect(await readLocalHealthPresentationObservations(scope)).toEqual([total]);
    expect(await readPendingLocalObservations(scope)).toEqual([]);
  });

  it('restores only the account-scoped canonical V1 score snapshot after restart', async () => {
    const scope = 'account:user-1:apple-health';
    const snapshot = calculateCanonicalHealthIntelligence({
      activity: { steps: 10_000, stepGoal: 10_000, exerciseMinutes: 30, exerciseTarget: 30, balance: 80 },
      sleep: { minutes: 480, targetMinutes: 480, deep: 80, rem: 80, efficiency: 80, consistency: 80 },
      nutrition: { protein: 80, hydration: 80, foodQuality: 80, clinical: 80 },
      calm: { hrv: 80, stress: 80, mindfulness: 80 },
      stressRecovery: { hrv: 80, sleep: 80, adaptation: 80 },
      recovery: { sleep: 80, body: 80, activityBalance: 80, lifestyle: 80 },
      cycle: { applicable: false }
    }, '2026-09-14T10:00:00.000Z');
    await persistLocalCanonicalHealthSnapshot(scope, snapshot);
    expect(await readLocalCanonicalHealthSnapshot(scope)).toEqual(snapshot);
    expect(await readLocalCanonicalHealthSnapshot('account:user-2:apple-health')).toBeNull();
  });

  it('recomputes a cumulative day from the complete retained window after an incremental delta', async () => {
    const scope = 'account:user-1:apple-health';
    await persistLocalSyncBatch(scope, [observation(100, false, 'record-1')], { steps: 'anchor-1' });
    await recomputeLocalHealthAggregates(scope, '2026-09-13T01:00:00.000Z', 330, Date.parse('2026-09-13T01:00:00.000Z'));
    await persistLocalSyncBatch(scope, [observation(50, false, 'record-2')], { steps: 'anchor-2' });
    const aggregates = await recomputeLocalHealthAggregates(scope, '2026-09-13T02:00:00.000Z', 330, Date.parse('2026-09-13T02:00:00.000Z'));
    expect(aggregates.find((item) => item.metricType === 'steps')?.value).toBe(150);
    expect((await readLocalHealthAggregates(scope))[0].aggregateVersion).toBe('HEALTH_AGGREGATION_V2');
  });

  it('invalidates deleted source records and recovers an interrupted dirty aggregate state', async () => {
    const scope = 'account:user-1:apple-health';
    await persistLocalSyncBatch(scope, [observation(100, false, 'record-1')], { steps: 'anchor-1' });
    await recomputeLocalHealthAggregates(scope, '2026-09-13T01:00:00.000Z', 330, Date.parse('2026-09-13T01:00:00.000Z'));
    await persistLocalSyncBatch(scope, [observation(0, true, 'record-1')], { steps: 'anchor-2' });
    const aggregates = await ensureLocalHealthAggregatesCurrent(scope, 330, Date.parse('2026-09-13T02:00:00.000Z'));
    expect(aggregates).toEqual([]);
  });
});
