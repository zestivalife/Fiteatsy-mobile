import { HealthObservationDraft, WearableSyncPayload, WellnessSnapshot } from '../types';
import type {CanonicalDailyAggregate} from '@fiteatsy/health-intelligence';
import { mergeWellnessInputs } from '../utils/wellness';
import { apiFetch, postJson } from './apiClient';
import { getHealthPlatformAdapter, type HealthAppId } from './healthPlatformAdapter';
import { getHealthScoreSummary, HealthScoreSummary } from './healthIntelligenceService';
import { beginWearableSyncRun, commitWearableCheckpoint, finishWearableSyncRun, type GovernedProvider } from './wearablePlatformService';
import { buildHealthSourceDiagnostics, type HealthSourceMetricDiagnostic } from './healthSourceDiagnostics';
import { acknowledgeLocalObservations, persistLocalHealthPresentationObservations, persistLocalSyncBatch, readLocalSyncCursors,
  readPendingLocalObservations,recomputeLocalHealthAggregates,markLocalHealthUploaded,readLocalHealthQueueDiagnostics,
  discardObsoletePendingActivityUploads } from './healthSyncLocalStore';
import { migrateLegacyHealthStorage } from './healthSyncShardedStore';
import { emitHealthSyncDiagnostic, newHealthSyncCorrelationId } from './healthSyncObservability';

export type HealthSyncConnectionState =
  | 'NOT_CONNECTED'
  | 'REQUESTING_PERMISSION'
  | 'CONNECTED'
  | 'PARTIAL'
  | 'NO_DATA'
  | 'ACTION_REQUIRED'
  | 'STALE'
  | 'REVOKED'
  | 'DENIED'
  | 'ERROR'
  | 'NOT_SUPPORTED'
  | 'INSUFFICIENT_DATA';

export type HealthSyncStatus = {
  fiteatsyClientId: string;
  overallStatus: HealthSyncConnectionState;
  lastSyncISO: string | null;
  latestMeasurementISO: string | null;
  recordsSynced: number;
  appleHealth: {
    connectionId?: string;
    connectionAuthority?: string;
    consentStatus?: string | null;
    status: HealthSyncConnectionState;
    freshness?: string;
    lastSuccessISO?: string | null;
    lastSyncISO: string | null;
    latestMeasurementISO: string | null;
    recordsSynced: number;
  };
  healthConnect: {
    connectionId?: string;
    connectionAuthority?: string;
    consentStatus?: string | null;
    status: HealthSyncConnectionState;
    freshness?: string;
    lastSuccessISO?: string | null;
    lastSyncISO: string | null;
    latestMeasurementISO: string | null;
    recordsSynced: number;
  };
  sources: Record<string, {
    recordsSynced: number;
    lastSyncISO: string | null;
    latestMeasurementISO: string | null;
  }>;
};

export type HealthSyncResult = {
  payload: WearableSyncPayload;
  observations: HealthObservationDraft[];
  accepted: number;
  duplicate: number;
  rejected: number;
  pendingCount: number;
  scores: HealthScoreSummary;
  status: HealthSyncStatus;
  wellness: WellnessSnapshot;
  diagnostics: HealthSourceMetricDiagnostic[];
};

export class HealthSyncUploadPendingError extends Error {
  payload: WearableSyncPayload;
  observations: HealthObservationDraft[];
  diagnostics: HealthSourceMetricDiagnostic[];

  constructor(payload: WearableSyncPayload, observations: HealthObservationDraft[]) {
    super('health_sync_upload_pending');
    this.payload = payload;
    this.observations = observations;
    this.diagnostics = buildHealthSourceDiagnostics(payload.provider === 'Apple Health' ? 'APPLE_HEALTH' : 'HEALTH_CONNECT', payload, { state: 'PENDING', errorClass: 'NETWORK_ERROR' });
  }
}

export class HealthSyncPostUploadRefreshError extends Error {
  payload: WearableSyncPayload;
  observations: HealthObservationDraft[];
  diagnostics: HealthSourceMetricDiagnostic[];
  /**
   * A post-upload error can occur either before the authoritative calculation
   * completed or while refreshing its projections.  Consumers must not treat
   * the former as a completed calculation.
   */
  recalculationCompleted: boolean;

  constructor(payload: WearableSyncPayload, observations: HealthObservationDraft[], recalculationCompleted = false) {
    super('health_sync_post_upload_refresh_pending');
    this.payload = payload;
    this.observations = observations;
    this.recalculationCompleted = recalculationCompleted;
    this.diagnostics = buildHealthSourceDiagnostics(payload.provider === 'Apple Health' ? 'APPLE_HEALTH' : 'HEALTH_CONNECT', payload, { state: 'SUCCESS' });
  }
}

export const HEALTH_SYNC_PIPELINE_TIMEOUT_MS = 90_000;
// Keep rich observation payloads comfortably below Express' default 100 KB
// JSON body limit. First-sync heart-rate samples carry source metadata and can
// exceed that boundary when the previous 250-record chunk is used.
export const HEALTH_SYNC_UPLOAD_BATCH_SIZE = 50;
// The native first-sync reader is itself bounded (250 anchored samples per
// supported metric plus presentation aggregates). Allow that bounded payload
// to drain in one explicit sync while retaining small, idempotently
// acknowledged HTTP batches. The previous 10-batch ceiling stranded common
// Apple Health backfills above 500 records with no automatic continuation, so
// final recalculation and lastFullySyncedAtISO were never reached.
export const HEALTH_SYNC_MAX_UPLOAD_BATCHES_PER_RUN = 50;
export const HEALTH_SYNC_MAX_UPLOAD_CYCLES_PER_RUN = 4;
export const HEALTH_OBSERVATION_FUTURE_TOLERANCE_MS = 5 * 60_000;
export const isFutureDatedHealthObservation = (observation: HealthObservationDraft, now = Date.now()) => {
  const measuredAt = Date.parse(observation.measuredAtISO);
  return Number.isFinite(measuredAt) && measuredAt > now + HEALTH_OBSERVATION_FUTURE_TOLERANCE_MS;
};
export const withHealthSyncPipelineTimeout = <T>(operation: Promise<T>, code: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(code)), HEALTH_SYNC_PIPELINE_TIMEOUT_MS);
    operation.then((value) => { clearTimeout(timeout); resolve(value); },
      (error) => { clearTimeout(timeout); reject(error); });
  });

export type HealthObservationDto = HealthObservationDraft & {
  id: string;
  fiteatsyClientId: string;
  createdAtISO: string;
};

const deriveObservations = (payload: WearableSyncPayload): HealthObservationDraft[] => payload.observations ?? [];
const scoreOrExisting = (value: number | null | undefined, existing: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : existing;

const positiveOrExisting = (value: number | null | undefined, existing: number) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : existing;

export const wellnessFromHealthScores = (
  previous: WellnessSnapshot,
  payload: Pick<WearableSyncPayload, 'metrics'> | null,
  scores: HealthScoreSummary
): WellnessSnapshot => {
  const metrics = payload?.metrics;
  const next = mergeWellnessInputs({
    ...previous,
    heartRateAvg: positiveOrExisting(metrics?.heartRateAvg, previous.heartRateAvg),
    sleepHours: positiveOrExisting(metrics?.sleepHours, previous.sleepHours),
    movementMinutes: positiveOrExisting(metrics?.movementMinutes, previous.movementMinutes),
    focusMinutes: positiveOrExisting(metrics?.focusMinutes, previous.focusMinutes),
    breathingMinutes: positiveOrExisting(metrics?.breathingMinutes, previous.breathingMinutes),
    hydrationLiters: positiveOrExisting(metrics?.hydrationLiters, previous.hydrationLiters),
    recoveryScore: scoreOrExisting(scores.recoveryScore, previous.recoveryScore),
    nourishmentScore: scoreOrExisting(scores.nourishmentScore ?? scores.nutritionScore, previous.nourishmentScore),
    wellnessScore: scoreOrExisting(scores.physicalWellnessIndex ?? scores.overallScore, previous.wellnessScore),
    stressScore: scores.stressResilienceScore == null
      ? (scores.calmScore == null ? previous.stressScore : Math.max(0, 100 - scores.calmScore))
      : Math.max(0, 100 - scores.stressResilienceScore)
  });

  return {
    ...next,
    recoveryScore: scoreOrExisting(scores.recoveryScore, next.recoveryScore),
    nourishmentScore: scoreOrExisting(scores.nourishmentScore ?? scores.nutritionScore, next.nourishmentScore),
    wellnessScore: scoreOrExisting(scores.physicalWellnessIndex ?? scores.overallScore, next.wellnessScore),
    stressScore: scores.stressResilienceScore == null
      ? (scores.calmScore == null ? next.stressScore : Math.max(0, 100 - scores.calmScore))
      : Math.max(0, 100 - scores.stressResilienceScore)
  };
};

export const wellnessFromCanonicalAggregates=(previous:WellnessSnapshot,aggregates:CanonicalDailyAggregate[],scores:HealthScoreSummary,
  healthDay=new Date(Date.now()-new Date().getTimezoneOffset()*60_000).toISOString().slice(0,10)):WellnessSnapshot=>{
  const value=(metric:string)=>aggregates.find(row=>row.healthDay===healthDay&&row.metricType===metric)?.value;
  const next=mergeWellnessInputs({...previous,heartRateAvg:positiveOrExisting(value('heart_rate')??value('resting_heart_rate'),previous.heartRateAvg),
    sleepHours:positiveOrExisting(value('sleep_minutes')==null?undefined:(value('sleep_minutes') as number)/60,previous.sleepHours),
    movementMinutes:positiveOrExisting(value('active_minutes')??value('workout_minutes'),previous.movementMinutes),
    hydrationLiters:positiveOrExisting(value('hydration_ml')==null?undefined:(value('hydration_ml') as number)/1000,previous.hydrationLiters)});
  return wellnessFromHealthScores(next,null,scores);
};

export const getHealthSyncStatus = () => apiFetch<HealthSyncStatus>('/v1/health/sync/status');

export const getLatestHealthObservations = (limit = 10) =>
  apiFetch<{ total: number; limit: number; offset: number; items: HealthObservationDto[] }>(
    `/v1/health/observations?limit=${encodeURIComponent(String(limit))}`
  );

export type HealthSyncActivity = {
  id:string;
  provider:'APPLE_HEALTH'|'HEALTH_CONNECT';
  trigger:string;
  status:'RUNNING'|'SUCCESS'|'PARTIAL'|'FAILED';
  startedAtISO:string;
  completedAtISO:string|null;
  metricsUpdated:number;
  duplicatesSkipped:number;
  recordsDeleted:number;
  message:string|null;
};

export const getHealthSyncActivity = (limit = 10) =>
  apiFetch<{items:HealthSyncActivity[]}>(`/v1/health/sync-runs?limit=${encodeURIComponent(String(limit))}`);

/**
 * Storage migration is intentionally owned by the existing health-sync
 * pipeline, but startup callers must establish readiness before beginning a
 * native provider read.  The retained V1/V2 archive remains intact until this
 * succeeds and V3 activation is committed.
 */
export const prepareLocalHealthStorage = (scope: string) =>
  migrateLegacyHealthStorage(scope, -new Date().getTimezoneOffset());

export const runHealthSync = async (
  appId: HealthAppId,
  previousWellness: WellnessSnapshot,
  governed?: { connectionId: string; provider: GovernedProvider; trigger: 'INITIAL_CONNECT' | 'MANUAL' | 'FOREGROUND_RESUME' | 'BACKGROUND' | 'RETRY'; localScope?: string },
  options: {
    forceSourceBackfill?: boolean;
    liveOnly?: boolean;
    localScope?: string;
    storageReady?: boolean;
    onLocalComplete?: (result: {
      payload: WearableSyncPayload;
      observations: HealthObservationDraft[];
      aggregates: CanonicalDailyAggregate[];
    }) => void | Promise<void>;
  } = {}
): Promise<HealthSyncResult> => {
  const correlationId = newHealthSyncCorrelationId();
  const provider = appId === 'apple-health' ? 'APPLE_HEALTH' : 'HEALTH_CONNECT';
  const syncStartedAt = Date.now();
  let run: Awaited<ReturnType<typeof beginWearableSyncRun>> | null = null;
  let payload: WearableSyncPayload | null = null;
  let observations: HealthObservationDraft[] = [];
  let uploadCompleted = false;
  let recalculationCompleted = false;
  try {
    // Local source access is the first I/O boundary. A backend checkpoint lookup
    // must never delay or prevent HealthKit / Health Connect from returning data.
    const localScope = options.localScope ?? governed?.localScope ?? governed?.connectionId ?? `ungoverned:${appId}`;
    // Coordinator-driven startup establishes this readiness after navigation is
    // available. Other callers retain the existing safe migration behaviour.
    if (!options.storageReady) await prepareLocalHealthStorage(localScope);
    await discardObsoletePendingActivityUploads(localScope);
    const localCursors = await readLocalSyncCursors(localScope);
    const adapter = getHealthPlatformAdapter();
    if (adapter.appId !== appId) throw new Error('health_provider_not_available');
    payload = await withHealthSyncPipelineTimeout(
      adapter.queryAllSupportedMetrics(localCursors, { forceBackfill: options.forceSourceBackfill, liveOnly: options.liveOnly }),
      'health_sync_native_read_timeout'
    );
    observations = deriveObservations(payload);
    emitHealthSyncDiagnostic({ event:'LOCAL_READ',correlationId,provider,durationMs:Date.now()-syncStartedAt,
      recordsRead:observations.length });
    const anchors = (payload as WearableSyncPayload & { anchors?: Record<string,string> }).anchors ?? {};
    // Cursor advancement and normalized/tombstone persistence are one durable
    // local transaction and always precede every backend operation.
    await persistLocalSyncBatch(localScope, observations, anchors);
    await persistLocalHealthPresentationObservations(localScope, payload.presentationObservations ?? []);
    const readAtISO=new Date().toISOString();
    const canonicalAggregates=await recomputeLocalHealthAggregates(localScope,readAtISO,-new Date().getTimezoneOffset());
    // Native reads and durable local persistence are the user-facing sync
    // boundary. Backend upload/recalculation may continue afterward without
    // keeping the Health Sync dialog or the JS interaction plane blocked.
    await options.onLocalComplete?.({ payload, observations, aggregates: canonicalAggregates });
    // Sync-run telemetry must not become a prerequisite for ingestion. The
    // observation endpoint independently enforces authenticated ownership and
    // active provider consent.
    run = governed ? await beginWearableSyncRun(governed.connectionId, governed.provider, governed.trigger).catch(() => null) : null;

    let accepted = 0, duplicate = 0, rejected = 0, updated = 0, deleted = 0;
    const readUploadablePending = async () => {
      while (true) {
        const batch = await readPendingLocalObservations(localScope, HEALTH_SYNC_UPLOAD_BATCH_SIZE);
        const invalidFuture = batch.filter((item) => isFutureDatedHealthObservation(item.observation));
        if (!invalidFuture.length) return batch;
        // A future-dated HealthKit record cannot be accepted by the canonical
        // server contract. Remove only those proven-invalid queue entries so a
        // single legacy record cannot poison every retry behind it.
        await acknowledgeLocalObservations(localScope, invalidFuture.map((item) => item.recordKey));
        emitHealthSyncDiagnostic({ event:'QUEUE_INVALID_FUTURE_DISCARDED',correlationId,provider,
          recordsRejected:invalidFuture.length });
        const valid = batch.filter((item) => !isFutureDatedHealthObservation(item.observation));
        if (valid.length) return valid;
      }
    };
    let pending = await readUploadablePending();
    emitHealthSyncDiagnostic({ event:'QUEUE_STATE',correlationId,provider,...await readLocalHealthQueueDiagnostics(localScope) });
    let uploadCycleCount = 0;
    while (pending.length && uploadCycleCount < HEALTH_SYNC_MAX_UPLOAD_CYCLES_PER_RUN && rejected === 0) {
      let uploadBatchCount = 0;
      while (pending.length && uploadBatchCount < HEALTH_SYNC_MAX_UPLOAD_BATCHES_PER_RUN) {
        const ingest = await withHealthSyncPipelineTimeout(postJson<{ accepted: number; duplicate: number; rejected: number; updated: number; deleted: number }>(
          '/v1/health/observations:batch', {
            observations: pending.map((item) => item.observation),
            recalculateIntelligence: false
          }), 'health_sync_upload_timeout');
        accepted += ingest.accepted; duplicate += ingest.duplicate; rejected += ingest.rejected;
        updated += ingest.updated ?? 0; deleted += ingest.deleted ?? 0;
        if (ingest.rejected > 0) break;
        await acknowledgeLocalObservations(localScope, pending.map((item) => item.recordKey));
        emitHealthSyncDiagnostic({ event:'UPLOAD_BATCH',correlationId,provider,recordsRead:pending.length,
          recordsAccepted:ingest.accepted,recordsUpdated:ingest.updated??0,recordsDeleted:ingest.deleted??0,
          recordsRejected:ingest.rejected });
        uploadBatchCount += 1;
        pending = await readUploadablePending();
      }
      uploadCycleCount += 1;
    }
    uploadCompleted = rejected === 0 && pending.length === 0;
    if(uploadCompleted){
      await withHealthSyncPipelineTimeout(apiFetch('/v1/health/intelligence:recalculate',{
        method:'POST',
        body:JSON.stringify({
          healthDay:new Date(Date.now()-new Date().getTimezoneOffset()*60_000).toISOString().slice(0,10),
          timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
          aggregateAssertions:canonicalAggregates
        }),
        timeoutMs:60_000
      }),'health_sync_recalculation_timeout');
      recalculationCompleted = true;
      await markLocalHealthUploaded(localScope,true);
    }
    if (governed && Object.keys(anchors).length && rejected === 0) {
      await withHealthSyncPipelineTimeout(Promise.all(Object.entries(anchors).map(([metricScope, checkpoint]) =>
        commitWearableCheckpoint({ connectionId:governed.connectionId,provider:governed.provider,metricScope,
          ...(governed.provider === 'HEALTH_CONNECT' ? { cursorValue: checkpoint } : { anchorValue: checkpoint }),
          backfillComplete:true }))), 'health_sync_checkpoint_commit_timeout').catch(() => undefined);
    }
    if (run) await finishWearableSyncRun(run.id, { status: rejected ? 'PARTIAL' : 'SUCCESS', recordsRead: observations.length,
      recordsUploaded: observations.length, recordsInserted: accepted, recordsDuplicates: duplicate, recordsUpdated: updated, recordsDeleted: deleted,
      checkpointAfter: rejected === 0 ? anchors : undefined }).catch(() => undefined);

    if (payload.dataQuality.syncCounts) {
      payload.dataQuality.syncCounts.uploadRecordCount = observations.length;
      payload.dataQuality.syncCounts.persistedRecordCount = accepted + duplicate + updated;
    }

    const [scores, status] = await Promise.all([getHealthScoreSummary(), getHealthSyncStatus()]);
    emitHealthSyncDiagnostic({ event:'SYNC_COMPLETE',correlationId,provider,durationMs:Date.now()-syncStartedAt,
      recordsRead:observations.length,recordsAccepted:accepted,recordsUpdated:updated,recordsDeleted:deleted,
      recordsRejected:rejected,...await readLocalHealthQueueDiagnostics(localScope) });
    return { payload, observations, accepted, duplicate, rejected, pendingCount:pending.length, scores, status,
      diagnostics: buildHealthSourceDiagnostics(appId === 'apple-health' ? 'APPLE_HEALTH' : 'HEALTH_CONNECT', payload, { state: 'SUCCESS' }),
      wellness: wellnessFromCanonicalAggregates(previousWellness,canonicalAggregates,scores) };
  } catch (error) {
    emitHealthSyncDiagnostic({ event:'SYNC_FAILED',correlationId,provider,durationMs:Date.now()-syncStartedAt,
      recordsRead:observations.length,retryable:payload!=null,errorCode:error instanceof Error?error.message.slice(0,100):'UNKNOWN' });
    if (run) await finishWearableSyncRun(run.id, { status:'FAILED',recordsRead:0,recordsUploaded:0,recordsInserted:0,
      recordsDuplicates:0,recordsUpdated:0,recordsDeleted:0,errorStage:'SYNC',errorCode:error instanceof Error ? error.message.slice(0,100) : 'UNKNOWN',
      safeErrorSummary:'Wearable synchronization could not complete.' }).catch(() => undefined);
    // The native read and durable local write have already succeeded. Any later
    // failure belongs to the upload/backend plane and must not erase readable
    // device data or turn the provider into a disconnected state.
    if (payload && uploadCompleted) throw new HealthSyncPostUploadRefreshError(payload, observations, recalculationCompleted);
    if (payload) throw new HealthSyncUploadPendingError(payload, observations);
    throw error;
  }
};
