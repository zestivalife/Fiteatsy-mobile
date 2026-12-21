jest.mock('../src/services/apiClient', () => ({
  apiFetch: jest.fn(),
  postJson: jest.fn(),
}));
jest.mock('../src/services/healthPlatformAdapter', () => ({
  getHealthPlatformAdapter: jest.fn(),
}));
jest.mock('../src/services/healthIntelligenceService', () => ({
  getHealthScoreSummary: jest.fn(),
}));
jest.mock('../src/services/wearablePlatformService', () => ({
  beginWearableSyncRun: jest.fn(),
  commitWearableCheckpoint: jest.fn(),
  finishWearableSyncRun: jest.fn(),
}));
jest.mock('../src/services/healthSyncLocalStore', () => ({
  acknowledgeLocalCalculatedHealthResults: jest.fn(),
  markLocalHealthUploaded: jest.fn(),
  persistLocalHealthPresentationObservations: jest.fn(),
  persistLocalSyncBatch: jest.fn(),
  readLocalHealthQueueDiagnostics: jest.fn(),
  readLocalSyncCursors: jest.fn(),
  readPendingLocalCalculatedHealthResults: jest.fn(),
  recomputeLocalHealthAggregates: jest.fn(),
  stageLocalCalculatedHealthResults: jest.fn(),
}));
jest.mock('../src/services/healthSyncShardedStore', () => ({
  migrateLegacyHealthStorage: jest.fn(),
}));
jest.mock('../src/services/healthSyncObservability', () => ({
  emitHealthSyncDiagnostic: jest.fn(),
  newHealthSyncCorrelationId: jest.fn(() => 'android-health-sync-test'),
}));

import { apiFetch, postJson } from '../src/services/apiClient';
import { getHealthPlatformAdapter } from '../src/services/healthPlatformAdapter';
import { getHealthScoreSummary } from '../src/services/healthIntelligenceService';
import { migrateLegacyHealthStorage } from '../src/services/healthSyncShardedStore';
import {
  acknowledgeLocalCalculatedHealthResults,
  markLocalHealthUploaded,
  persistLocalHealthPresentationObservations,
  persistLocalSyncBatch,
  readLocalHealthQueueDiagnostics,
  readLocalSyncCursors,
  readPendingLocalCalculatedHealthResults,
  recomputeLocalHealthAggregates,
  stageLocalCalculatedHealthResults,
} from '../src/services/healthSyncLocalStore';
import { HealthSyncPostUploadRefreshError, HealthSyncUploadPendingError, runHealthSync } from '../src/services/healthSyncManager';

const payload = {
  provider: 'Health Connect',
  observations: [{
    metricType: 'steps', value: 4439, unit: 'count', measuredAtISO: '2026-12-14T12:00:00.000Z',
    sourceProvider: 'health_connect', syncKey: 'steps:4439', qualityStatus: 'accepted',
  }],
  presentationObservations: [],
  anchors: {},
  metrics: {},
  dataQuality: { confidence: 1, isEstimated: false, warnings: [], connectedMetrics: { steps: 'synced' } },
} as any;

const wellness = {
  heartRateAvg: 0, sleepHours: 0, movementMinutes: 0, focusMinutes: 0, breathingMinutes: 0,
  hydrationLiters: 0, recoveryScore: 0, nourishmentScore: 0, wellnessScore: 0, stressScore: 0,
} as any;

const prepareRun = () => {
  (getHealthPlatformAdapter as jest.Mock).mockReturnValue({
    appId: 'health-connect',
    queryAllSupportedMetrics: jest.fn().mockResolvedValue(payload),
  });
  (readLocalSyncCursors as jest.Mock).mockResolvedValue({});
  (persistLocalSyncBatch as jest.Mock).mockResolvedValue(undefined);
  (persistLocalHealthPresentationObservations as jest.Mock).mockResolvedValue(undefined);
  (recomputeLocalHealthAggregates as jest.Mock).mockResolvedValue([]);
  (stageLocalCalculatedHealthResults as jest.Mock).mockResolvedValue([]);
  (readPendingLocalCalculatedHealthResults as jest.Mock).mockResolvedValue([]);
  (readLocalHealthQueueDiagnostics as jest.Mock).mockResolvedValue({});
  (markLocalHealthUploaded as jest.Mock).mockResolvedValue(undefined);
};

describe('Android post-upload recalculation status', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prepareRun();
  });

  const calculatedResult = {
    resultKey: '2026-12-14|steps|HEALTH_AGGREGATION_V2', metricType: 'steps', healthDay: '2026-12-14',
    periodStartDay: '2026-12-14', periodEndDay: '2026-12-14', value: 4439, unit: 'count', aggregationMethod: 'DAILY_SUM',
    methodologyVersion: 'HEALTH_AGGREGATION_V2', aggregateVersion: 'HEALTH_AGGREGATION_V2', availabilityStatus: 'AVAILABLE',
    inputCoverage: { observationCount: 1, complete: true, availableMetricTypes: ['steps'], missingMetricTypes: [] },
    provenance: { aggregateSource: 'CANONICAL_RAW_RECOMPUTATION', sourcePriority: 500, latestMeasuredAtISO: '2026-12-14T12:00:00.000Z' },
    sourceProvider: 'health_connect', resultRevision: 1, acknowledgedRevision: 0,
    calculatedAtISO: '2026-12-14T12:00:00.000Z', idempotencyKey: 'calculated:HEALTH_AGGREGATION_V2:steps:2026-12-14:1'
  };

  it('keeps locally captured data when calculated-result upload cannot complete', async () => {
    (readPendingLocalCalculatedHealthResults as jest.Mock).mockResolvedValue([calculatedResult]);
    (postJson as jest.Mock).mockRejectedValueOnce(new Error('calculated_result_upload_failed'));

    await expect(runHealthSync('health-connect', wellness, undefined, { localScope: 'account:android' }))
      .rejects.toEqual(expect.objectContaining({
        constructor: HealthSyncUploadPendingError,
      }));
    expect(markLocalHealthUploaded).not.toHaveBeenCalled();
  });

  it('identifies a refresh failure after acknowledged calculated-result recalculation separately', async () => {
    (readPendingLocalCalculatedHealthResults as jest.Mock).mockResolvedValueOnce([calculatedResult]).mockResolvedValue([]);
    (postJson as jest.Mock).mockResolvedValueOnce({ accepted: 1, updated: 0, duplicate: 0, rejected: 0,
      acknowledgements: [{ idempotencyKey: calculatedResult.idempotencyKey, resultRevision: 1 }] });
    (getHealthScoreSummary as jest.Mock).mockRejectedValueOnce(new Error('projection_refresh_failed'));

    await expect(runHealthSync('health-connect', wellness, undefined, { localScope: 'account:android' }))
      .rejects.toEqual(expect.objectContaining({
        constructor: HealthSyncPostUploadRefreshError,
        recalculationCompleted: true,
      }));
    expect(markLocalHealthUploaded).toHaveBeenCalledWith('account:android', true);
    expect(acknowledgeLocalCalculatedHealthResults).toHaveBeenCalledWith('account:android', [{ idempotencyKey: calculatedResult.idempotencyKey, resultRevision: 1 }]);
  });

  it('does not re-enter storage migration after the coordinator has established storage readiness', async () => {
    (readPendingLocalCalculatedHealthResults as jest.Mock).mockResolvedValue([calculatedResult]);
    (postJson as jest.Mock).mockRejectedValueOnce(new Error('calculated_result_upload_failed'));

    await expect(runHealthSync('health-connect', wellness, undefined, {
      localScope: 'account:android',
      storageReady: true
    })).rejects.toEqual(expect.objectContaining({
      constructor: HealthSyncUploadPendingError,
    }));

    expect(migrateLegacyHealthStorage).not.toHaveBeenCalled();
  });
});
