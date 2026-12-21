import AsyncStorage from '@react-native-async-storage/async-storage';
import type { HealthObservationDraft } from '../types';
import type { LocalCanonicalHealthSnapshot } from './localHealthIntelligence';
import { HEALTH_AGGREGATION_VERSION, canonicalHealthDay, type CanonicalDailyAggregate } from '@fiteatsy/health-intelligence';
import {
  acknowledgeShardedPending,
  countShardedPending,
  discardShardedPending,
  healthObservationIdentity,
  isHealthStorageV3Active,
  persistShardedPresentation,
  persistShardedRecords,
  readShardedControlState,
  readShardedQueueDiagnostics,
  readShardedPending,
  recomputeShardedAggregates,
  migrateLegacyHealthStorage,
  writeShardedControlState,
  type HealthStorageLifecycle,
  type ShardedControlState,
  type StoredHealthRecord
} from './healthSyncShardedStore';

// V3 is a compact control document. Raw observation history and the pending
// upload queue are stored separately by the V3 persistence module.
const STORE_VERSION = 3;
const LEGACY_STORE_VERSIONS = [2, 1] as const;
const keyFor = (scope: string) => `@fiteatsy/health-sync-local-v${STORE_VERSION}:${scope}`;
const bootstrapKeyFor = (scope: string) => `@fiteatsy/health-sync-bootstrap-v${STORE_VERSION}:${scope}`;
const legacyBootstrapKeyFor = (scope: string, version: number) => `@fiteatsy/health-sync-bootstrap-v${version}:${scope}`;
// Installation identity is independent of the raw-store schema generation.
const INSTALLATION_KEY = '@fiteatsy/health-sync-installation-id';
const PREVIOUS_INSTALLATION_KEY = '@fiteatsy/health-sync-local-v1:installation-id';
const LEGACY_KEYS = ['@fiteatsy/wearable-installation-id', '@fiteatsy/wearable-last-foreground-sync'] as const;
// User-authorized one-time cleanup: the screenshot identified the obsolete
// 5,914-record queue at 2026-11-13T10:34:45Z. Never touch newer records.
const APPROVED_STALE_QUEUE_CUTOFF_ISO = '2026-11-13T10:35:00.000Z';
const approvedCleanupKeyFor = (scope: string) => `@fiteatsy/approved-health-queue-cleanup-2026-11-13:${scope}`;
const identity = healthObservationIdentity;

type StoredRecord = StoredHealthRecord;
export type HealthSyncLifecycleTimestamps = HealthStorageLifecycle;
export type LocalCalculatedHealthResult = {
  resultKey: string;
  metricType: string;
  healthDay: string;
  periodStartDay: string;
  periodEndDay: string;
  value: number | null;
  unit: string;
  aggregationMethod: string;
  methodologyVersion: string;
  aggregateVersion: string;
  availabilityStatus: 'AVAILABLE' | 'UNAVAILABLE';
  inputCoverage: { observationCount: number; complete: boolean; availableMetricTypes: string[]; missingMetricTypes: string[] };
  provenance: { aggregateSource: 'HEALTHKIT_STATISTICS' | 'CANONICAL_RAW_RECOMPUTATION'; sourcePriority: number; latestMeasuredAtISO: string | null };
  sourceProvider: 'apple_health' | 'health_connect' | null;
  resultRevision: number;
  acknowledgedRevision: number;
  calculatedAtISO: string;
  idempotencyKey: string;
};
type LocalSyncState = { records: Record<string, StoredRecord>; presentationRecords: Record<string, HealthObservationDraft>;
  cursors: Record<string, string>; providerConnected: boolean; canonicalScoreSnapshot: LocalCanonicalHealthSnapshot | null;
  aggregates:CanonicalDailyAggregate[]; aggregatesDirty:boolean; calculatedResults:Record<string,LocalCalculatedHealthResult>; lifecycle:HealthSyncLifecycleTimestamps };
const emptyState = (): LocalSyncState => ({ records: {}, presentationRecords: {}, cursors: {}, providerConnected: false,
  canonicalScoreSnapshot: null,aggregates:[],aggregatesDirty:false,calculatedResults:{},lifecycle:{lastHealthReadAtISO:null,lastSavedAtISO:null,lastUploadedAtISO:null,lastFullySyncedAtISO:null} });
const scopeOperations = new Map<string, Promise<unknown>>();
const serializeScopeOperation = <T>(scope: string, operation: () => Promise<T>): Promise<T> => {
  const previous = scopeOperations.get(scope) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  scopeOperations.set(scope, current);
  return current.finally(() => {
    if (scopeOperations.get(scope) === current) scopeOperations.delete(scope);
  });
};

const readState = async (scope: string): Promise<LocalSyncState> => {
  try {
    const parsed = await readShardedControlState(scope) as ShardedControlState | null;
    if (!parsed) return emptyState();
    const candidateSnapshot = parsed.canonicalScoreSnapshot;
    return { records: parsed.records ?? {}, presentationRecords: parsed.presentationRecords ?? {},
      cursors: parsed.cursors ?? {}, providerConnected: parsed.providerConnected === true,
      canonicalScoreSnapshot: candidateSnapshot != null && typeof candidateSnapshot === 'object'
        && 'calculationVersion' in candidateSnapshot
        && candidateSnapshot.calculationVersion === 'HEALTH_INTELLIGENCE_V1'
        ? candidateSnapshot as LocalCanonicalHealthSnapshot : null,
      aggregates:(parsed.aggregates??[]).filter(item=>item.aggregateVersion===HEALTH_AGGREGATION_VERSION),
      aggregatesDirty:parsed.aggregatesDirty===true||(parsed.aggregates??[]).some(item=>item.aggregateVersion!==HEALTH_AGGREGATION_VERSION),
      calculatedResults: Object.fromEntries(Object.entries(parsed.calculatedResults ?? {}).filter(([, value]) => value != null && typeof value === 'object')) as Record<string, LocalCalculatedHealthResult>,
      lifecycle:{...emptyState().lifecycle,...parsed.lifecycle} };
  } catch {
    return emptyState();
  }
};

const ensureWritableStorage = (scope: string) => migrateLegacyHealthStorage(scope, -new Date().getTimezoneOffset());

const writeState = async (scope: string, state: LocalSyncState) => {
  await ensureWritableStorage(scope);
  const pendingCalculatedResults = Object.fromEntries(Object.entries(state.calculatedResults)
    .filter(([, result]) => result.resultRevision > result.acknowledgedRevision));
  const boundedAggregates = [...state.aggregates]
    .sort((left, right) => right.healthDay.localeCompare(left.healthDay) || left.metricType.localeCompare(right.metricType));
  while (boundedAggregates.length && JSON.stringify(boundedAggregates).length > 512 * 1024) boundedAggregates.pop();
  const persistedState = { ...state, aggregates: boundedAggregates, calculatedResults: pendingCalculatedResults };
  const pendingUploadCount = Object.keys(pendingCalculatedResults).length;
  await writeShardedControlState(scope, persistedState);
  await AsyncStorage.multiSet([
    [keyFor(scope), JSON.stringify(state)],
    [bootstrapKeyFor(scope), JSON.stringify({
      pendingUploadCount,
      providerConnected: state.providerConnected,
      canonicalScoreSnapshot: state.canonicalScoreSnapshot,
      aggregates: boundedAggregates,
      aggregatesDirty: state.aggregatesDirty,
      calculatedResults: pendingCalculatedResults,
      lifecycle: state.lifecycle
    })]
  ]);
};

const emptyBootstrapSnapshot = () => ({
  pendingUploadCount: 0, providerConnected: false, canonicalScoreSnapshot: null as LocalCanonicalHealthSnapshot | null,
  aggregates: [] as CanonicalDailyAggregate[], aggregatesDirty: false, calculatedResults: {} as Record<string, LocalCalculatedHealthResult>, lifecycle: emptyState().lifecycle
});

const readBootstrapSnapshot = async (scope: string) => {
  // The legacy bootstrap is intentionally small and contains the last display
  // projection. Never fall back to the legacy raw-history key.
  // The bounded V3 projection is safe to read directly. It is written only
  // after migration commits, so startup need not inspect activation metadata
  // before restoring its small display snapshot.
  let raw = await AsyncStorage.getItem(bootstrapKeyFor(scope));
  if (!raw) {
    for (const version of LEGACY_STORE_VERSIONS) {
      raw = await AsyncStorage.getItem(legacyBootstrapKeyFor(scope, version));
      if (raw) break;
    }
  }
  if (!raw) return emptyBootstrapSnapshot();
  try {
    const parsed = JSON.parse(raw) as Partial<Pick<LocalSyncState,
      'providerConnected' | 'canonicalScoreSnapshot' | 'aggregates' | 'aggregatesDirty' | 'calculatedResults' | 'lifecycle'>>
      & { pendingUploadCount?: number };
    return {
      pendingUploadCount: parsed.pendingUploadCount ?? 0,
      providerConnected: parsed.providerConnected === true,
      canonicalScoreSnapshot: parsed.canonicalScoreSnapshot?.calculationVersion === 'HEALTH_INTELLIGENCE_V1'
        ? parsed.canonicalScoreSnapshot : null,
      aggregates: (parsed.aggregates ?? []).filter((item) => item.aggregateVersion === HEALTH_AGGREGATION_VERSION),
      aggregatesDirty: parsed.aggregatesDirty === true,
      calculatedResults: parsed.calculatedResults ?? {},
      lifecycle: { ...emptyState().lifecycle, ...parsed.lifecycle }
    };
  } catch {
    return emptyBootstrapSnapshot();
  }
};

export const readLocalSyncCursors = (scope: string) =>
  serializeScopeOperation(scope, async () => (await readState(scope)).cursors);

export const readLocalHealthObservations = (scope: string) =>
  serializeScopeOperation(scope, async () => {
    const state = await readState(scope);
    return Object.values(state.records)
      .sort((left, right) => left.updatedAtISO.localeCompare(right.updatedAtISO))
      .map((record) => record.observation);
  });

export const readLocalHealthPresentationObservations = (scope: string) =>
  serializeScopeOperation(scope, async () => Object.values((await readState(scope)).presentationRecords));

export const persistLocalHealthPresentationObservations = (
  scope: string,
  observations: HealthObservationDraft[]
) => serializeScopeOperation(scope, async () => {
  await ensureWritableStorage(scope);
  const state = await readState(scope);
  await persistShardedPresentation(scope, observations, -new Date().getTimezoneOffset());
  for (const observation of observations) {
    const previous = state.presentationRecords[observation.metricType];
    if (!previous || observation.measuredAtISO >= previous.measuredAtISO) state.presentationRecords[observation.metricType] = observation;
  }
  if(observations.length)state.aggregatesDirty=true;
  await writeState(scope, state);
});

/** Active transport queues de-identified calculated results. Legacy raw
 * observation entries remain retained in V3 shards but are not uploaded by
 * the updated client flow and must not keep UI status permanently pending. */
export const countPendingLocalObservations = (scope: string) =>
  serializeScopeOperation(scope, async () => Object.values((await readState(scope)).calculatedResults)
    .filter((result) => result.resultRevision > result.acknowledgedRevision).length);

/** Retained only for legacy-store diagnostics and migration verification. The
 * updated client never uploads this raw queue. */
export const countPendingLegacyLocalObservations = (scope: string) =>
  serializeScopeOperation(scope, () => countShardedPending(scope));

export const readPendingLocalCalculatedHealthResults = (scope: string, limit = 250) =>
  serializeScopeOperation(scope, async () => Object.values((await readState(scope)).calculatedResults)
    .filter((result) => result.resultRevision > result.acknowledgedRevision)
    .sort((left, right) => left.calculatedAtISO.localeCompare(right.calculatedAtISO) || left.resultKey.localeCompare(right.resultKey))
    .slice(0, limit));

export const acknowledgeLocalCalculatedHealthResults = (
  scope: string,
  acknowledgements: Array<{ idempotencyKey: string; resultRevision: number }>
) => serializeScopeOperation(scope, async () => {
  if (!acknowledgements.length) return;
  const state = await readState(scope);
  const acknowledged = new Map(acknowledgements.map((item) => [item.idempotencyKey, item.resultRevision]));
  for (const result of Object.values(state.calculatedResults)) {
    const revision = acknowledged.get(result.idempotencyKey);
    if (revision != null && revision >= result.resultRevision) result.acknowledgedRevision = result.resultRevision;
  }
  await writeState(scope, state);
});

const localResultProvider = (aggregate: CanonicalDailyAggregate): 'apple_health' | 'health_connect' | null => {
  const source = String(aggregate.sourceProvider ?? '').toLowerCase();
  if (source === 'apple_health' || source === 'apple-health') return 'apple_health';
  if (source === 'health_connect' || source === 'health-connect' || source === 'google_health_connect') return 'health_connect';
  return null;
};

const calculatedResultKey = (metricType: string, healthDay: string, aggregateVersion: string) =>
  `${healthDay}|${metricType}|${aggregateVersion}`;

const resultContent = (result: Omit<LocalCalculatedHealthResult, 'resultRevision' | 'acknowledgedRevision' | 'calculatedAtISO' | 'idempotencyKey'>) => JSON.stringify({
  metricType: result.metricType,
  healthDay: result.healthDay,
  periodStartDay: result.periodStartDay,
  periodEndDay: result.periodEndDay,
  value: result.value,
  unit: result.unit,
  aggregationMethod: result.aggregationMethod,
  methodologyVersion: result.methodologyVersion,
  aggregateVersion: result.aggregateVersion,
  availabilityStatus: result.availabilityStatus,
  inputCoverage: result.inputCoverage,
  provenance: result.provenance,
  sourceProvider: result.sourceProvider
});

const unavailableResult = (existing: LocalCalculatedHealthResult, calculatedAtISO: string): LocalCalculatedHealthResult => {
  const resultRevision = existing.resultRevision + 1;
  return {
    ...existing,
    value: null,
    availabilityStatus: 'UNAVAILABLE',
    inputCoverage: { ...existing.inputCoverage, complete: false, missingMetricTypes: [existing.metricType] },
    resultRevision,
    calculatedAtISO,
    idempotencyKey: `calculated:${existing.aggregateVersion}:${existing.metricType}:${existing.healthDay}:${resultRevision}`
  };
};

/** Stages only daily derived values and metadata. The result contract never
 * persists source observation ids, sample values, or source lineages. An
 * existing result is invalidated only by an explicit native deletion for the
 * same metric/day; absence in a later read never deletes local health data. */
export const stageLocalCalculatedHealthResults = (
  scope: string,
  aggregates: CanonicalDailyAggregate[],
  deletedObservations: HealthObservationDraft[] = [],
  fallbackOffsetMinutes = -new Date().getTimezoneOffset(),
  calculatedAtISO = new Date().toISOString()
) => serializeScopeOperation(scope, async () => {
  await ensureWritableStorage(scope);
  const state = await readState(scope);
  for (const aggregate of aggregates) {
    const resultKey = calculatedResultKey(aggregate.metricType, aggregate.healthDay, aggregate.aggregateVersion);
    const previous = state.calculatedResults[resultKey];
    const base: Omit<LocalCalculatedHealthResult, 'resultRevision' | 'acknowledgedRevision' | 'calculatedAtISO' | 'idempotencyKey'> = {
      resultKey,
      metricType: aggregate.metricType,
      healthDay: aggregate.healthDay,
      periodStartDay: aggregate.healthDay,
      periodEndDay: aggregate.healthDay,
      value: aggregate.value,
      unit: aggregate.unit,
      aggregationMethod: aggregate.method,
      methodologyVersion: 'HEALTH_AGGREGATION_V2',
      aggregateVersion: aggregate.aggregateVersion,
      availabilityStatus: 'AVAILABLE',
      inputCoverage: {
        observationCount: aggregate.sourceObservationIds.length,
        complete: aggregate.rawLineageAvailable,
        availableMetricTypes: [aggregate.metricType],
        missingMetricTypes: []
      },
      provenance: {
        aggregateSource: aggregate.aggregateSource,
        sourcePriority: aggregate.sourcePriority,
        latestMeasuredAtISO: aggregate.latestMeasuredAtISO
      },
      sourceProvider: localResultProvider(aggregate)
    };
    if (previous && resultContent(previous) === resultContent(base)) continue;
    const resultRevision = (previous?.resultRevision ?? 0) + 1;
    state.calculatedResults[resultKey] = {
      ...base,
      resultRevision,
      acknowledgedRevision: previous?.acknowledgedRevision ?? 0,
      calculatedAtISO,
      idempotencyKey: `calculated:${base.aggregateVersion}:${base.metricType}:${base.healthDay}:${resultRevision}`
    };
  }
  const calculatedAggregateKeys = new Set(aggregates.map((aggregate) =>
    calculatedResultKey(aggregate.metricType, aggregate.healthDay, aggregate.aggregateVersion)));
  for (const observation of deletedObservations.filter((item) => item.deleted)) {
    const healthDay = canonicalHealthDay(observation, fallbackOffsetMinutes);
    const key = calculatedResultKey(observation.metricType, healthDay, HEALTH_AGGREGATION_VERSION);
    const existing = state.calculatedResults[key];
    if (existing?.availabilityStatus === 'AVAILABLE' && !calculatedAggregateKeys.has(key)) {
      state.calculatedResults[key] = unavailableResult(existing, calculatedAtISO);
    }
  }
  await writeState(scope, state);
  return Object.values(state.calculatedResults)
    .filter((result) => result.resultRevision > result.acknowledgedRevision)
    .sort((left, right) => left.calculatedAtISO.localeCompare(right.calculatedAtISO) || left.resultKey.localeCompare(right.resultKey));
});

export const readLocalHealthQueueDiagnostics = (scope: string, nowMs = Date.now()) =>
  serializeScopeOperation(scope, async () => ({
    ...await readShardedQueueDiagnostics(scope, nowMs),
    calculatedResultPendingCount: Object.values((await readState(scope)).calculatedResults)
      .filter((result) => result.resultRevision > result.acknowledgedRevision).length
  }));

export const performApprovedStaleHealthQueueCleanup = (scope: string) =>
  serializeScopeOperation(scope, async () => {
    if (!await isHealthStorageV3Active(scope)) return 0;
    const markerKey = approvedCleanupKeyFor(scope);
    if (await AsyncStorage.getItem(markerKey)) return 0;
    const removed = await discardShardedPending(scope, (record) => record.updatedAtISO <= APPROVED_STALE_QUEUE_CUTOFF_ISO);
    await AsyncStorage.setItem(markerKey, APPROVED_STALE_QUEUE_CUTOFF_ISO);
    return removed;
  });

const ACTIVITY_UPLOAD_METRICS = new Set(['steps','distance','active_energy','active_minutes','workout_minutes']);
/** Removes only unacknowledged Activity uploads before a fresh platform read.
 * Successfully uploaded observations, history, aggregates and scores remain.
 * The new daily platform snapshots are then persisted with stable identities. */
export const discardObsoletePendingActivityUploads = (scope:string) =>
  serializeScopeOperation(scope,async()=>{
    if (!await isHealthStorageV3Active(scope)) return 0;
    return discardShardedPending(scope, (record) => ACTIVITY_UPLOAD_METRICS.has(record.observation.metricType));
  });

export const readLocalHealthProviderConnected = (scope: string) =>
  serializeScopeOperation(scope, async () => (await readState(scope)).providerConnected);

export const markLocalHealthProviderConnected = (scope: string) =>
  serializeScopeOperation(scope, async () => {
    const state = await readState(scope);
    state.providerConnected = true;
    await writeState(scope, state);
  });

export const readLocalCanonicalHealthSnapshot = (scope: string) =>
  serializeScopeOperation(scope, async () => (await readBootstrapSnapshot(scope)).canonicalScoreSnapshot);

export const persistLocalCanonicalHealthSnapshot = (scope: string, snapshot: LocalCanonicalHealthSnapshot) =>
  serializeScopeOperation(scope, async () => {
    if (await isHealthStorageV3Active(scope)) {
      const state = await readState(scope);
      state.canonicalScoreSnapshot = snapshot;
      await writeState(scope, state);
      return;
    }
    const current = await readBootstrapSnapshot(scope);
    await AsyncStorage.setItem(legacyBootstrapKeyFor(scope, 2), JSON.stringify({ ...current, canonicalScoreSnapshot: snapshot }));
  });

export const readLocalHealthAggregates = (scope:string) => serializeScopeOperation(scope,async()=>(await readState(scope)).aggregates);
export const readLocalHealthLifecycle = (scope:string) => serializeScopeOperation(scope,async()=>(await readState(scope)).lifecycle);
/**
 * Reads only the bounded startup projection. It never touches the retained raw
 * HealthKit store: legacy installations without this projection start empty
 * and populate it on the next explicit or observer-driven sync.
 *
 * Startup must remain a cheap local restore. Dirty aggregates are deliberately
 * not recomputed here; the explicit/observer sync pipeline owns that work.
 */
export const readLocalHealthBootstrapSnapshot = (scope: string) =>
  serializeScopeOperation(scope, () => readBootstrapSnapshot(scope));
export const persistLocalHealthAggregates = (scope:string,aggregates:CanonicalDailyAggregate[],readAtISO:string) =>
  serializeScopeOperation(scope,async()=>{const state=await readState(scope);state.aggregates=aggregates;
    state.aggregatesDirty=false;
    state.lifecycle={...state.lifecycle,lastHealthReadAtISO:readAtISO,lastSavedAtISO:new Date().toISOString()};await writeState(scope,state);});
/** Rebuilds from the complete retained account/platform window. The raw write,
 * dirty marker and this replacement are serialized so a crash is detectable. */
export const recomputeLocalHealthAggregates = (scope:string,readAtISO:string,fallbackOffsetMinutes:number,nowMs=Date.now()) =>
  serializeScopeOperation(scope,async()=>{await ensureWritableStorage(scope);const state=await readState(scope);
    state.aggregates=await recomputeShardedAggregates(scope,fallbackOffsetMinutes,nowMs);
    state.aggregatesDirty=false;state.canonicalScoreSnapshot=null;
    state.lifecycle={...state.lifecycle,lastHealthReadAtISO:readAtISO,lastSavedAtISO:new Date(nowMs).toISOString()};
    await writeState(scope,state);return state.aggregates;
  });
export const ensureLocalHealthAggregatesCurrent=(scope:string,fallbackOffsetMinutes:number,nowMs=Date.now())=>
  serializeScopeOperation(scope,async()=>{await ensureWritableStorage(scope);const state=await readState(scope);
    if(!state.aggregatesDirty&&state.aggregates.every(item=>item.aggregateVersion===HEALTH_AGGREGATION_VERSION))return state.aggregates;
    state.aggregates=await recomputeShardedAggregates(scope,fallbackOffsetMinutes,nowMs);state.aggregatesDirty=false;
    state.canonicalScoreSnapshot=null;state.lifecycle={...state.lifecycle,lastSavedAtISO:new Date(nowMs).toISOString()};
    await writeState(scope,state);return state.aggregates;
  });
export const markLocalHealthUploaded = (scope:string,fullySynced:boolean) => serializeScopeOperation(scope,async()=>{
  const state=await readState(scope);const at=new Date().toISOString();state.lifecycle={...state.lifecycle,lastUploadedAtISO:at,
    lastFullySyncedAtISO:fullySynced?at:state.lifecycle.lastFullySyncedAtISO};await writeState(scope,state);
});

export const getOrCreateHealthInstallationId = async () => {
  const existing = await AsyncStorage.getItem(INSTALLATION_KEY);
  if (existing) return existing;
  const previous = await AsyncStorage.getItem(PREVIOUS_INSTALLATION_KEY);
  const created = previous ?? `install-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await AsyncStorage.setItem(INSTALLATION_KEY, created);
  // Remove the superseded duplicate key after migrating its value when present.
  await AsyncStorage.multiRemove([...LEGACY_KEYS]);
  return created;
};

export const migrateLegacyHealthInstallationId = async () => {
  const canonical = await AsyncStorage.getItem(INSTALLATION_KEY);
  if (canonical) {
    await AsyncStorage.multiRemove([...LEGACY_KEYS]);
    return canonical;
  }
  const legacy = await AsyncStorage.getItem(PREVIOUS_INSTALLATION_KEY)
    ?? await AsyncStorage.getItem('@fiteatsy/wearable-installation-id');
  if (!legacy) return getOrCreateHealthInstallationId();
  await AsyncStorage.setItem(INSTALLATION_KEY, legacy);
  await AsyncStorage.multiRemove([...LEGACY_KEYS]);
  return legacy;
};

/** Atomically persists normalized records/tombstones and their resulting cursors. */
export const persistLocalSyncBatch = (
  scope: string,
  observations: HealthObservationDraft[],
  cursors: Record<string, string>
) => serializeScopeOperation(scope, async () => {
  await ensureWritableStorage(scope);
  const state = await readState(scope);
  const updatedAtISO = new Date().toISOString();
  await persistShardedRecords(scope, observations.map((observation) => ({ observation, uploaded: false, updatedAtISO })), -new Date().getTimezoneOffset());
  for (const observation of observations) {
    if(observation.deleted&&observation.sourceRecordId){
      for(const [existingKey,existing] of Object.entries(state.records)){
        if(existing.observation.sourceProvider===observation.sourceProvider&&existing.observation.sourceRecordId===observation.sourceRecordId)
          delete state.records[existingKey];
      }
      for(const [existingKey,existing] of Object.entries(state.presentationRecords)){
        if(existing.sourceProvider===observation.sourceProvider&&existing.sourceRecordId===observation.sourceRecordId)
          delete state.presentationRecords[existingKey];
      }
    }
    if (observation.deleted) continue;
    const previous = state.records[observation.metricType];
    if (!previous || observation.measuredAtISO >= previous.observation.measuredAtISO) {
      state.records[observation.metricType] = { observation, uploaded: false, updatedAtISO };
    }
  }
  if(observations.length){state.aggregatesDirty=true;state.canonicalScoreSnapshot=null;}
  state.cursors = { ...state.cursors, ...cursors };
  await writeState(scope, state);
});

export const readPendingLocalObservations = (scope: string, limit = 250) => serializeScopeOperation(scope, async () => {
  return readShardedPending(scope, limit);
});

export const acknowledgeLocalObservations = (scope: string, recordKeys: string[]) => serializeScopeOperation(scope, async () => {
  await ensureWritableStorage(scope);
  await acknowledgeShardedPending(scope, recordKeys);
  await writeState(scope, await readState(scope));
});
