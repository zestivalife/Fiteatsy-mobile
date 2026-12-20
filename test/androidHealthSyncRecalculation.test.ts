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
  acknowledgeLocalObservations: jest.fn(),
  discardObsoletePendingActivityUploads: jest.fn(),
  markLocalHealthUploaded: jest.fn(),
  persistLocalHealthPresentationObservations: jest.fn(),
  persistLocalSyncBatch: jest.fn(),
  readLocalHealthQueueDiagnostics: jest.fn(),
  readLocalSyncCursors: jest.fn(),
  readPendingLocalObservations: jest.fn(),
  recomputeLocalHealthAggregates: jest.fn(),
}));
jest.mock('../src/services/healthSyncShardedStore', () => ({
  migrateLegacyHealthStorage: jest.fn(),
}));
jest.mock('../src/services/healthSyncObservability', () => ({
  emitHealthSyncDiagnostic: jest.fn(),
  newHealthSyncCorrelationId: jest.fn(() => 'android-health-sync-test'),
}));

import { apiFetch } from '../src/services/apiClient';
import { getHealthPlatformAdapter } from '../src/services/healthPlatformAdapter';
import { getHealthScoreSummary } from '../src/services/healthIntelligenceService';
import { migrateLegacyHealthStorage } from '../src/services/healthSyncShardedStore';
import {
  discardObsoletePendingActivityUploads,
  markLocalHealthUploaded,
  persistLocalHealthPresentationObservations,
  persistLocalSyncBatch,
  readLocalHealthQueueDiagnostics,
  readLocalSyncCursors,
  readPendingLocalObservations,
  recomputeLocalHealthAggregates,
} from '../src/services/healthSyncLocalStore';
import { HealthSyncPostUploadRefreshError, runHealthSync } from '../src/services/healthSyncManager';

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
  (discardObsoletePendingActivityUploads as jest.Mock).mockResolvedValue(undefined);
  (readLocalSyncCursors as jest.Mock).mockResolvedValue({});
  (persistLocalSyncBatch as jest.Mock).mockResolvedValue(undefined);
  (persistLocalHealthPresentationObservations as jest.Mock).mockResolvedValue(undefined);
  (recomputeLocalHealthAggregates as jest.Mock).mockResolvedValue([]);
  (readPendingLocalObservations as jest.Mock).mockResolvedValue([]);
  (readLocalHealthQueueDiagnostics as jest.Mock).mockResolvedValue({});
  (markLocalHealthUploaded as jest.Mock).mockResolvedValue(undefined);
};

describe('Android post-upload recalculation status', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prepareRun();
  });

  it('keeps a completed upload distinct from a failed authoritative recalculation', async () => {
    (apiFetch as jest.Mock).mockRejectedValueOnce(new Error('recalculation_failed'));

    await expect(runHealthSync('health-connect', wellness, undefined, { localScope: 'account:android' }))
      .rejects.toEqual(expect.objectContaining({
        constructor: HealthSyncPostUploadRefreshError,
        recalculationCompleted: false,
      }));
    expect(markLocalHealthUploaded).not.toHaveBeenCalled();
  });

  it('identifies a refresh failure after an acknowledged recalculation separately', async () => {
    (apiFetch as jest.Mock).mockResolvedValueOnce(undefined);
    (getHealthScoreSummary as jest.Mock).mockRejectedValueOnce(new Error('projection_refresh_failed'));

    await expect(runHealthSync('health-connect', wellness, undefined, { localScope: 'account:android' }))
      .rejects.toEqual(expect.objectContaining({
        constructor: HealthSyncPostUploadRefreshError,
        recalculationCompleted: true,
      }));
    expect(markLocalHealthUploaded).toHaveBeenCalledWith('account:android', true);
  });

  it('does not re-enter storage migration after the coordinator has established storage readiness', async () => {
    (apiFetch as jest.Mock).mockRejectedValueOnce(new Error('recalculation_failed'));

    await expect(runHealthSync('health-connect', wellness, undefined, {
      localScope: 'account:android',
      storageReady: true
    })).rejects.toEqual(expect.objectContaining({
      constructor: HealthSyncPostUploadRefreshError,
      recalculationCompleted: false,
    }));

    expect(migrateLegacyHealthStorage).not.toHaveBeenCalled();
  });
});
