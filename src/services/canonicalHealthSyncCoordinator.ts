import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, InteractionManager } from 'react-native';
import { useAppContext } from '../state/AppContext';
import type { HealthObservationDraft } from '../types';
import { HEALTH_METRIC_REGISTRY, type HealthMetricDefinition } from './healthMetricRegistry';
import { getHealthPlatformAdapter, type HealthProviderState } from './healthPlatformAdapter';
import { deriveHealthProviderState, providerStatusCopy, type HealthMetricQueryState, type HealthUploadState } from './healthSyncState';
import {
  getHealthSyncActivity,
  getHealthSyncStatus,
  getLatestHealthObservations,
  type HealthObservationDto,
  type HealthSyncActivity,
  type HealthSyncResult,
  type HealthSyncStatus,
  HealthSyncPostUploadRefreshError,
  HealthSyncUploadPendingError,
  prepareLocalHealthStorage,
  runHealthSync,
  wellnessFromCanonicalAggregates
} from './healthSyncManager';
import { getProductionStarOrb, getHealthIntelligenceV1, type CandidateStarOrbValidation, type FrameworkScore, type HealthIntelligenceV1, type HealthScoreSummary } from './healthIntelligenceService';
import { countPendingLocalObservations, getOrCreateHealthInstallationId, markLocalHealthProviderConnected,
  migrateLegacyHealthInstallationId, readLocalHealthBootstrapSnapshot,
  performApprovedStaleHealthQueueCleanup,
  persistLocalCanonicalHealthSnapshot,
  readLocalHealthAggregates, readLocalHealthLifecycle, readLocalHealthPresentationObservations,
  type HealthSyncLifecycleTimestamps } from './healthSyncLocalStore';
import type {CanonicalDailyAggregate} from '@fiteatsy/health-intelligence';
import { buildPresentedHealthObservations, mergeHealthPresentationObservations } from './healthMetricPresentation';
import { calculateCanonicalHealthIntelligenceFromAggregates, hasCalculatedCanonicalScore,
  markCanonicalSnapshotStale, preferCanonicalHealthSnapshot, type LocalCanonicalHealthSnapshot,
  type LocalFrameworkScore } from './localHealthIntelligence';
import { registerWearableBackgroundSync } from './wearableBackgroundSync';
import { acceptWearableConsent, reconcileWearableConnection, type GovernedProvider } from './wearablePlatformService';
import { traceSessionLifecycle } from './sessionLifecycleTrace';
import { buildHealthSourceDiagnostics } from './healthSourceDiagnostics';
import { ApiClientError } from './apiClient';

export type { HealthObservationDto } from './healthSyncManager';

export type HomeHealthRefreshEndpoint =
  | 'syncStatus'
  | 'latestObservations'
  | 'syncActivity'
  | 'canonicalIntelligence'
  | 'starOrb';
type HomeHealthRefreshRequests = {
  syncStatus: () => Promise<HealthSyncStatus>;
  latestObservations: () => Promise<Awaited<ReturnType<typeof getLatestHealthObservations>>>;
  syncActivity: () => Promise<Awaited<ReturnType<typeof getHealthSyncActivity>>>;
  canonicalIntelligence: () => Promise<HealthIntelligenceV1>;
  starOrb: () => Promise<CandidateStarOrbValidation>;
};
type HomeHealthRefreshHandlers = {
  syncStatus: (value: HealthSyncStatus) => void | Promise<void>;
  latestObservations: (value: Awaited<ReturnType<typeof getLatestHealthObservations>>) => void | Promise<void>;
  syncActivity: (value: Awaited<ReturnType<typeof getHealthSyncActivity>>) => void | Promise<void>;
  canonicalIntelligence: (value: HealthIntelligenceV1) => void | Promise<void>;
  starOrb: (value: CandidateStarOrbValidation) => void | Promise<void>;
};
type HomeHealthRefreshResult =
  | { endpoint: HomeHealthRefreshEndpoint; status: 'fulfilled' }
  | { endpoint: HomeHealthRefreshEndpoint; status: 'rejected'; reason: unknown };

const homeRefreshFailureDetails = (error: unknown) => ({
  status: error instanceof ApiClientError ? error.status ?? null : null,
  errorCategory: error instanceof ApiClientError ? error.code : error instanceof Error ? error.name : 'UNKNOWN'
});

export const refreshHomeHealthResponses = async (
  requests: HomeHealthRefreshRequests,
  handlers: HomeHealthRefreshHandlers
) => {
  const execute = <K extends HomeHealthRefreshEndpoint>(endpoint: K): Promise<HomeHealthRefreshResult> =>
    requests[endpoint]().then(async (value) => {
      await (handlers[endpoint] as (resolved: typeof value) => void | Promise<void>)(value);
      return { endpoint, status: 'fulfilled' as const };
    }).catch((reason: unknown) => ({ endpoint, status: 'rejected' as const, reason }));
  const results = await Promise.all((Object.keys(requests) as HomeHealthRefreshEndpoint[]).map(execute));
  const starOrbSucceeded = results.some((result) => result.endpoint === 'starOrb' && result.status === 'fulfilled');
  results.forEach((result) => {
    if (result.status === 'fulfilled') return;
    console.warn('[HomeHealthRefresh] request failed; preserving last valid endpoint state', {
      endpoint: result.endpoint,
      ...homeRefreshFailureDetails(result.reason),
      starOrbSucceeded
    });
  });
  return results;
};


export type CanonicalHealthMetricState = {
  definition: HealthMetricDefinition;
  sourcePlatform: GovernedProvider;
  supported: boolean;
  queryState: HealthMetricQueryState;
  observation: HealthObservationDto | null;
  localRecordCount: number;
  uploadState: HealthUploadState;
  errorClass: string | null;
};

const toDto = (item: HealthObservationDraft, clientId: string, index: number): HealthObservationDto => ({
  ...item,
  id: `local:${item.syncKey ?? item.sourceRecordId ?? index}`,
  fiteatsyClientId: clientId,
  createdAtISO: new Date().toISOString()
});

const serverSnapshot = (value: HealthIntelligenceV1): LocalCanonicalHealthSnapshot => ({
  calculationVersion: value.calculationVersion,
  calculatedAt: value.latestCalculationAt,
  inputWindow: { startAtISO: null, endAtISO: value.latestSourceReadAt },
  inputFreshness: value.scores.healthIntelligence.freshness,
  source: 'CACHED_CANONICAL_SERVER',
  scores: value.scores
});

const candidateFrameworkScore=(score:CandidateStarOrbValidation['days'][number]['activity']):Omit<FrameworkScore,'calculationVersion'>&{calculationVersion:string}=>({
  key:score.domain,score:score.score,status:score.status,confidence:score.confidence,trend:null,componentCoverage:score.componentCoverage,healthDay:score.healthDay,
  inputsUsed:score.inputsUsed,inputsMissing:score.inputsMissing,inputsNotApplicable:[],methodologyPending:[],
  contributingFactors:score.contributingFactors,recommendedActions:[],explanation:score.explanation,
  freshness:score.inputFreshness==='STALE'?'STALE':score.inputFreshness==='CURRENT'?'CURRENT':'UNKNOWN',
  calculationVersion:score.methodologyVersion,calculatedAt:score.calculatedAt
});

export const candidateResponseToHomeSnapshot=(value:CandidateStarOrbValidation)=>{
  const current=value.days.at(-1);if(!current)return null;
  const recovery=candidateFrameworkScore(current.recovery);
  const mindComposite=value.mindComposite?candidateFrameworkScore(value.mindComposite):null;
  return {methodologyVersion:value.methodologyVersion,activation:value.activation,sourceCoverage:value.sourceCoverage,mindComposite,
    scores:{activity:candidateFrameworkScore(current.activity),sleep:candidateFrameworkScore(current.sleep),nutrition:candidateFrameworkScore(current.nourishment),calm:candidateFrameworkScore(current.calm),mind:candidateFrameworkScore(current.mind),recovery},
    recoveryTrend:value.days.map(day=>({dayKey:day.healthDay,score:day.recovery.score,status:day.recovery.status,
      calculatedAt:day.recovery.calculatedAt,calculationVersion:day.recovery.methodologyVersion}))};
};

export type CandidateHomeSnapshot = NonNullable<ReturnType<typeof candidateResponseToHomeSnapshot>>;

type AuthoritativeScore = Pick<LocalFrameworkScore,
  'score' | 'status' | 'confidence' | 'freshness' | 'calculationVersion' | 'calculatedAt'
>;

const scoreTimestamp = (score: Pick<AuthoritativeScore, 'calculatedAt'> | null | undefined) => {
  const value = score?.calculatedAt ? Date.parse(score.calculatedAt) : Number.NaN;
  return Number.isFinite(value) ? value : null;
};

export const resolveAuthoritativeHealthScore = <
  TCandidate extends AuthoritativeScore,
  TCanonical extends AuthoritativeScore
>(
  candidate: TCandidate | null | undefined,
  canonical: TCanonical | null | undefined,
  context: Pick<CandidateHomeSnapshot, 'activation' | 'methodologyVersion'> | null | undefined
): TCandidate | TCanonical | null => {
  if (!candidate) return canonical ?? null;
  const candidateTime = scoreTimestamp(candidate);
  const candidateEligible = context?.activation === 'ISOLATED_VALIDATION_ONLY'
    && typeof context.methodologyVersion === 'string'
    && context.methodologyVersion.length > 0
    && candidate.calculationVersion === context.methodologyVersion
    && candidateTime != null;
  if (!candidateEligible) return canonical ?? null;
  if (!canonical) return candidate;

  // Calculation timestamps describe comparable events only inside the same
  // methodology. Across methodologies, retain the established production
  // Star Orb authority rather than silently substituting another formula.
  if (candidate.calculationVersion !== canonical.calculationVersion) return candidate;

  const canonicalTime = scoreTimestamp(canonical);
  if (canonicalTime == null) return candidate;
  if (canonicalTime > candidateTime) return canonical;
  if (candidateTime > canonicalTime) return candidate;

  // Equal-version, equal-time results use explicit freshness as the final
  // deterministic tie-breaker. Status is intentionally not preferred so a
  // confirmed newer/equal-time invalidation remains a genuine invalidation.
  const freshnessRank = { CURRENT: 2, UNKNOWN: 1, STALE: 0 } as const;
  return freshnessRank[candidate.freshness] >= freshnessRank[canonical.freshness]
    ? candidate
    : canonical;
};

const candidateSnapshotTime = (snapshot: CandidateHomeSnapshot) => Math.max(
  ...Object.values(snapshot.scores).map((score) => Date.parse(score.calculatedAt)).filter(Number.isFinite),
  0
);

export const reconcileCandidateHomeSnapshot = (
  current: CandidateHomeSnapshot | null,
  incoming: CandidateHomeSnapshot | null
): CandidateHomeSnapshot | null => {
  if (!incoming) return current;
  if (!current) return incoming;
  const currentTime = candidateSnapshotTime(current);
  const incomingTime = candidateSnapshotTime(incoming);
  if (incomingTime < currentTime) return current;
  if (incoming.methodologyVersion !== current.methodologyVersion) return incoming;
  const byDay = new Map(current.recoveryTrend.map((item) => [item.dayKey, item]));
  incoming.recoveryTrend.forEach((item) => {
    const previous = byDay.get(item.dayKey);
    if (!previous || Date.parse(item.calculatedAt) >= Date.parse(previous.calculatedAt)) byDay.set(item.dayKey, item);
  });
  return { ...incoming, recoveryTrend: [...byDay.values()].sort((a, b) => a.dayKey.localeCompare(b.dayKey)) };
};

export const mergeCandidateIntoCanonicalSnapshot = (
  current: LocalCanonicalHealthSnapshot | null,
  incoming: CandidateHomeSnapshot | null
): LocalCanonicalHealthSnapshot | null => {
  if (!current || !incoming) return current;
  const calculatedAt = new Date(Math.max(
    Date.parse(current.calculatedAt) || 0,
    candidateSnapshotTime(incoming)
  )).toISOString();
  const resolve = <T extends keyof CandidateHomeSnapshot['scores']>(key: T) =>
    resolveAuthoritativeHealthScore(incoming.scores[key], current.scores[key], incoming) ?? current.scores[key];
  return {
    ...current,
    calculatedAt,
    source: 'CACHED_RECONCILED_SCORES',
    scores: {
      ...current.scores,
      activity: resolve('activity'),
      sleep: resolve('sleep'),
      nutrition: resolve('nutrition'),
      calm: resolve('calm'),
      mind: incoming.mindComposite ?? resolve('mind'),
      recovery: resolve('recovery')
    }
  };
};

export const shouldPreserveAccountScopedSnapshot = (currentScope: string | null, nextScope: string | null) =>
  currentScope != null && currentScope === nextScope;

export const countAvailableHealthMetrics = (metrics: CanonicalHealthMetricState[]) =>
  metrics.filter((metric) => metric.queryState === 'DATA_AVAILABLE').length;

export const canPublishHealthSyncResult = ({
  requestScope,
  currentScope,
  requestGeneration,
  currentGeneration
}: {
  requestScope: string | null;
  currentScope: string | null;
  requestGeneration: number;
  currentGeneration: number;
}) => requestScope != null
  && requestScope === currentScope
  && requestGeneration === currentGeneration;

export const hasIncompleteAuthoritativeRecalculation = (error: unknown) =>
  error instanceof HealthSyncPostUploadRefreshError && !error.recalculationCompleted;

/**
 * InteractionManager does not establish navigation readiness for native-driver
 * splash animations. The foreground health-storage path must wait for the
 * authenticated Main surface that owns the active account scope.
 */
export const canPrepareHealthStorageAfterDashboard = ({
  dashboardReadyScope,
  localScope,
  appState
}: {
  dashboardReadyScope: string | null;
  localScope: string | null;
  appState: string | null;
}) => localScope != null && dashboardReadyScope === localScope && appState === 'active';

const useCreateCanonicalHealthSyncCoordinator = () => {
  const { authSession, bootstrapped, wellness, onboarding, setWellness, setSelectedDeviceId } = useAppContext();
  const adapter = useMemo(() => getHealthPlatformAdapter(), []);
  const sourceName = adapter.platform === 'APPLE_HEALTH' ? 'Apple Health' : 'Health Connect';
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const refreshQueued = useRef(false);
  const queuedSyncOptions = useRef<{ forceSourceBackfill?: boolean; liveOnly?: boolean }>({});
  const awaitingPermissionReturn = useRef(false);
  const foregroundRefreshAt = useRef(0);
  const remoteRefreshGeneration = useRef(0);
  const starOrbRefreshGeneration = useRef(0);
  const hydratedSnapshotScope = useRef<string | null>(null);
  const syncGeneration = useRef(0);
  const currentSyncScope = useRef<string | null>(null);
  const syncLocalMetricsRef = useRef<((options?: { forceSourceBackfill?: boolean; liveOnly?: boolean }) => Promise<void>) | null>(null);
  const automaticallySyncedScope = useRef<string|null>(null);
  const storageReadyScope = useRef<string | null>(null);
  const dashboardReadyScope = useRef<string | null>(null);
  const storagePreparationByScope = useRef(new Map<string, Promise<void>>());
  const storagePreparationQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingStorageSyncOptions = useRef<{ pending: boolean; options: { forceSourceBackfill?: boolean; liveOnly?: boolean } }>({ pending: false, options: {} });
  const forceBackfill = useRef(false);
  const connectionIdOverride = useRef<string | null>(null);
  const [providerState, setProviderState] = useState<HealthProviderState>('AVAILABLE');
  const [uploadState, setUploadState] = useState<HealthUploadState>('IDLE');
  const [status, setStatus] = useState<HealthSyncStatus | null>(null);
  const [observations, setObservations] = useState<HealthObservationDto[]>([]);
  const [presentationObservations, setPresentationObservations] = useState<HealthObservationDto[]>([]);
  const [activity, setActivity] = useState<HealthSyncActivity[]>([]);
  const [queryStates, setQueryStates] = useState<Record<string, HealthMetricQueryState>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<HealthSyncResult['diagnostics']>([]);
  const [localHydrated, setLocalHydrated] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [storageReadinessAttempt, setStorageReadinessAttempt] = useState(0);
  const [pendingUploadCount, setPendingUploadCount] = useState(0);
  const [canonicalIntelligence, setCanonicalIntelligence] = useState<LocalCanonicalHealthSnapshot | null>(null);
  const [candidateIntelligence,setCandidateIntelligence]=useState<ReturnType<typeof candidateResponseToHomeSnapshot>>(null);
  const [aggregates,setAggregates]=useState<CanonicalDailyAggregate[]>([]);
  const [lifecycle,setLifecycle]=useState<HealthSyncLifecycleTimestamps>({lastHealthReadAtISO:null,lastSavedAtISO:null,lastUploadedAtISO:null,lastFullySyncedAtISO:null});
  const localScope = useMemo(() => authSession
    ? `account:${authSession.accountId}:${adapter.appId}`
    : null, [adapter.appId, authSession]);
  currentSyncScope.current = localScope;

  const mergeLocalObservations = useCallback((items: HealthObservationDraft[]) => {
    const deletedIds = new Set(items.filter((item) => item.deleted).map((item) => item.sourceRecordId).filter(Boolean));
    const local = items.filter((item) => !item.deleted).map((item, index) => toDto(item, status?.fiteatsyClientId ?? 'local', index));
    setObservations((current) => {
      const byIdentity = new Map(current
        .filter((item) => !item.sourceRecordId || !deletedIds.has(item.sourceRecordId))
        .map((item) => [item.syncKey ?? item.id, item]));
      local.forEach((item) => byIdentity.set(item.syncKey ?? item.id, item));
      return [...byIdentity.values()];
    });
  }, [status?.fiteatsyClientId]);

  const mergePresentationObservations = useCallback((items: HealthObservationDraft[]) => {
    const local = items.map((item, index) => toDto(item, status?.fiteatsyClientId ?? 'local', index));
    setPresentationObservations((current) => mergeHealthPresentationObservations(current, local));
  }, [status?.fiteatsyClientId]);

  const applyStarOrbSnapshot = useCallback((nextCandidate: CandidateStarOrbValidation) => {
    const incoming = candidateResponseToHomeSnapshot(nextCandidate);
    setCandidateIntelligence((current) => reconcileCandidateHomeSnapshot(current, incoming));
    setCanonicalIntelligence((current) => mergeCandidateIntoCanonicalSnapshot(current, incoming));
  }, []);

  const refreshStarOrbSnapshot = useCallback(async () => {
    const generation = ++starOrbRefreshGeneration.current;
    try {
      const nextCandidate = await getProductionStarOrb();
      if (!mounted.current || generation !== starOrbRefreshGeneration.current) return;
      applyStarOrbSnapshot(nextCandidate);
    } catch (reason) {
      console.warn('[HomeHealthRefresh] request failed; preserving last valid endpoint state', {
        endpoint: 'starOrb',
        ...homeRefreshFailureDetails(reason),
        starOrbSucceeded: false
      });
    }
  }, [applyStarOrbSnapshot]);

  const refreshRemoteSnapshot = useCallback(async () => {
    const generation = ++remoteRefreshGeneration.current;
    const starOrbGeneration = ++starOrbRefreshGeneration.current;
    const appliesToCurrentGeneration = () => mounted.current && generation === remoteRefreshGeneration.current;
    const locallyAvailable = await adapter.isAvailable().catch(() => false);
    const results = await refreshHomeHealthResponses({
      syncStatus: getHealthSyncStatus,
      latestObservations: () => getLatestHealthObservations(200),
      syncActivity: () => getHealthSyncActivity(8),
      canonicalIntelligence: getHealthIntelligenceV1,
      starOrb: getProductionStarOrb
    }, {
      syncStatus: (nextStatus) => {
        if (!appliesToCurrentGeneration()) return;
        setStatus(nextStatus);
        setProviderState(deriveHealthProviderState(nextStatus, adapter.platform, locallyAvailable));
      },
      latestObservations: (nextObservations) => {
        if (!appliesToCurrentGeneration()) return;
        setObservations((current) => {
          const byIdentity = new Map(current.map((item) => [item.syncKey ?? item.id, item]));
          nextObservations.items.forEach((item) => byIdentity.set(item.syncKey ?? item.id, item));
          return [...byIdentity.values()];
        });
      },
      syncActivity: (nextActivity) => { if (appliesToCurrentGeneration()) setActivity(nextActivity.items); },
      canonicalIntelligence: async (nextIntelligence) => {
        if (!appliesToCurrentGeneration()) return;
        const snapshot = serverSnapshot(nextIntelligence);
        setCanonicalIntelligence((current) => preferCanonicalHealthSnapshot(current, snapshot));
      },
      starOrb: (nextCandidate) => {
        if (appliesToCurrentGeneration() && starOrbGeneration === starOrbRefreshGeneration.current) {
          applyStarOrbSnapshot(nextCandidate);
        }
      }
    });
    if (!appliesToCurrentGeneration()) return;
    const statusFailed = results.some((result) => result.endpoint === 'syncStatus' && result.status === 'rejected');
    if (statusFailed) setProviderState((current) => current === 'CONNECTED'
      ? current
      : locallyAvailable ? 'AVAILABLE' : 'UNAVAILABLE');
  }, [adapter, applyStarOrbSnapshot]);

  const queueStorageReadinessRetry = useCallback((options: { forceSourceBackfill?: boolean; liveOnly?: boolean } = {}) => {
    const pending = pendingStorageSyncOptions.current;
    pendingStorageSyncOptions.current = {
      pending: true,
      options: {
        forceSourceBackfill: Boolean(pending.options.forceSourceBackfill || options.forceSourceBackfill),
        // A requested full read must never be narrowed to a live-only retry.
        liveOnly: pending.options.liveOnly === false || options.liveOnly === false
          ? false : Boolean(pending.options.liveOnly || options.liveOnly)
      }
    };
    setStorageReadinessAttempt((attempt) => attempt + 1);
  }, []);

  const prepareStorageWhenIdle = useCallback((scope: string) => {
    const existing = storagePreparationByScope.current.get(scope);
    if (existing) return existing;
    // Account changes must not begin a second native migration while the
    // prior account still owns an AsyncStorage write operation.  Failures do
    // not poison the queue: a later requested retry remains possible.
    const preparation = storagePreparationQueue.current
      .catch(() => undefined)
      .then(async () => {
        // These existing mutations share the one startup path so they cannot
        // overlap snapshot persistence during the Splash-to-Main transition.
        await migrateLegacyHealthInstallationId();
        await prepareLocalHealthStorage(scope);
        await performApprovedStaleHealthQueueCleanup(scope);
      })
      .then(() => undefined);
    storagePreparationByScope.current.set(scope, preparation);
    storagePreparationQueue.current = preparation.catch(() => undefined);
    void preparation.then(
      () => { if (storagePreparationByScope.current.get(scope) === preparation) storagePreparationByScope.current.delete(scope); },
      () => { if (storagePreparationByScope.current.get(scope) === preparation) storagePreparationByScope.current.delete(scope); }
    );
    return preparation;
  }, []);

  const syncLocalMetrics = useCallback(async (options: { forceSourceBackfill?: boolean; liveOnly?: boolean } = {}) => {
    if (!authSession || !localScope) return;
    if (!storageReady || storageReadyScope.current !== localScope) {
      queueStorageReadinessRetry(options);
      setUploadState('PENDING');
      setMessage('Preparing secure local health storage. Existing data remains protected.');
      return;
    }
    const requestedGeneration=++syncGeneration.current;
    if (inFlight.current) {
      refreshQueued.current = true;
      queuedSyncOptions.current = {
        forceSourceBackfill: queuedSyncOptions.current.forceSourceBackfill || options.forceSourceBackfill,
        liveOnly: queuedSyncOptions.current.liveOnly || options.liveOnly
      };
      return;
    }
    inFlight.current = true;
    const activeGeneration=requestedGeneration;
    traceSessionLifecycle('HEALTH_SYNC_START', { trigger: options.forceSourceBackfill ? 'BACKFILL' : 'AUTOMATIC_OR_MANUAL' });
    setUploadState('UPLOADING');
    setMessage(`Reading ${sourceName}…`);
    setQueryStates(Object.fromEntries(adapter.getSupportedMetricRegistry().map((key) => [key, 'QUERYING'])));
    const connection = adapter.platform === 'APPLE_HEALTH' ? status?.appleHealth : status?.healthConnect;
    const connectionId = connectionIdOverride.current ?? connection?.connectionId ?? null;
    try {
      const applyLocalCompletion = async (localResult: {
        payload: Awaited<ReturnType<typeof adapter.queryAllSupportedMetrics>>;
        observations: HealthObservationDraft[];
        aggregates: CanonicalDailyAggregate[];
      }) => {
        const nextLifecycle = await readLocalHealthLifecycle(localScope);
        if (!mounted.current || !canPublishHealthSyncResult({
          requestScope: localScope,
          currentScope: currentSyncScope.current,
          requestGeneration: activeGeneration,
          currentGeneration: syncGeneration.current
        })) return;
        mergeLocalObservations(localResult.observations);
        mergePresentationObservations(localResult.payload.presentationObservations ?? []);
        setAggregates(localResult.aggregates);
        setLifecycle(nextLifecycle);
        const localDiagnostics = buildHealthSourceDiagnostics(adapter.platform, localResult.payload, { state: 'PENDING' });
        setDiagnostics(localDiagnostics);
        const nextQueries: Record<string, HealthMetricQueryState> = {};
        const nextErrors: Record<string, string | null> = {};
        HEALTH_METRIC_REGISTRY.forEach((definition) => {
          const diagnostic = localDiagnostics.find((item) => item.metricKey === definition.metricKey);
          if (!diagnostic?.supported) return;
          nextQueries[definition.metricKey] = diagnostic.localQueryState === 'DATA_AVAILABLE' ? 'DATA_AVAILABLE'
            : diagnostic.localQueryState === 'TIMEOUT' ? 'TIMEOUT'
            : diagnostic.localQueryState === 'ERROR' ? 'ERROR' : 'NO_VISIBLE_DATA';
          nextErrors[definition.metricKey] = nextQueries[definition.metricKey] === 'ERROR' ? 'NATIVE_ERROR'
            : nextQueries[definition.metricKey] === 'TIMEOUT' ? 'TIMEOUT' : null;
        });
        setQueryStates(nextQueries);
        setErrors(nextErrors);
        setMessage('Health data is available on this device. Secure upload continues in the background.');
      };
      const result = await runHealthSync(adapter.appId, wellness, connectionId ? {
        connectionId,
        provider: adapter.platform,
        trigger: 'MANUAL',
        localScope
      } : undefined, { ...options, localScope, storageReady: true, onLocalComplete: applyLocalCompletion });
      if (!mounted.current || !canPublishHealthSyncResult({
        requestScope: localScope,
        currentScope: currentSyncScope.current,
        requestGeneration: activeGeneration,
        currentGeneration: syncGeneration.current
      })) return;
      mergeLocalObservations(result.observations);
      mergePresentationObservations(result.payload.presentationObservations ?? []);
      setSelectedDeviceId(adapter.appId);
      setWellness(result.wellness);
      const [remainingPending, nextAggregates, nextLifecycle] = await Promise.all([
        countPendingLocalObservations(localScope),
        readLocalHealthAggregates(localScope),
        readLocalHealthLifecycle(localScope)
      ]);
      if (!mounted.current || !canPublishHealthSyncResult({
        requestScope: localScope,
        currentScope: currentSyncScope.current,
        requestGeneration: activeGeneration,
        currentGeneration: syncGeneration.current
      })) return;
      setPendingUploadCount(remainingPending);
      setAggregates(nextAggregates);
      setLifecycle(nextLifecycle);
      setDiagnostics(result.diagnostics);
      setProviderState('CONNECTED');
      await markLocalHealthProviderConnected(localScope);
      if (!mounted.current || !canPublishHealthSyncResult({
        requestScope: localScope,
        currentScope: currentSyncScope.current,
        requestGeneration: activeGeneration,
        currentGeneration: syncGeneration.current
      })) return;
      setUploadState(result.rejected > 0 ? 'ERROR' : remainingPending > 0 ? 'PENDING' : 'SYNCED');
      const nextQueries: Record<string, HealthMetricQueryState> = {};
      const nextErrors: Record<string, string | null> = {};
      HEALTH_METRIC_REGISTRY.forEach((definition) => {
        const nativeKey = adapter.platform === 'APPLE_HEALTH' ? definition.appleHealthType : definition.healthConnectRecord;
        if (!nativeKey) return;
        const diagnostic = result.diagnostics.find((item) => item.metricKey === nativeKey);
        const hasData = result.observations.some((item) => !item.deleted && item.metricType === definition.backendCanonicalType);
        nextQueries[definition.metricKey] = hasData ? 'DATA_AVAILABLE'
          : diagnostic?.localQueryState === 'TIMEOUT' ? 'TIMEOUT'
          : diagnostic?.localQueryState === 'ERROR' ? 'ERROR' : 'NO_VISIBLE_DATA';
        nextErrors[definition.metricKey] = nextQueries[definition.metricKey] === 'ERROR' ? 'NATIVE_ERROR'
          : nextQueries[definition.metricKey] === 'TIMEOUT' ? 'TIMEOUT' : null;
      });
      setQueryStates(nextQueries);
      setErrors(nextErrors);
      const count = result.observations.filter((item) => !item.deleted).length;
      setMessage(count ? `${count} local records available` : `No visible ${sourceName} data found in the requested date ranges.`);
      void refreshRemoteSnapshot();
    } catch (error) {
      if (!mounted.current || !canPublishHealthSyncResult({
        requestScope: localScope,
        currentScope: currentSyncScope.current,
        requestGeneration: activeGeneration,
        currentGeneration: syncGeneration.current
      })) return;
      if (error instanceof HealthSyncUploadPendingError || error instanceof HealthSyncPostUploadRefreshError) {
        const recalculationIncomplete = hasIncompleteAuthoritativeRecalculation(error);
        const [currentAggregates, pendingUploadCount, nextLifecycle] = await Promise.all([
          readLocalHealthAggregates(localScope),
          countPendingLocalObservations(localScope),
          readLocalHealthLifecycle(localScope)
        ]);
        await markLocalHealthProviderConnected(localScope);
        if (!mounted.current || !canPublishHealthSyncResult({
          requestScope: localScope,
          currentScope: currentSyncScope.current,
          requestGeneration: activeGeneration,
          currentGeneration: syncGeneration.current
        })) return;
        mergeLocalObservations(error.observations);
        mergePresentationObservations(error.payload.presentationObservations ?? []);
        setSelectedDeviceId(adapter.appId);
        setWellness((current) => wellnessFromCanonicalAggregates(current,currentAggregates,{} as HealthScoreSummary));
        setPendingUploadCount(pendingUploadCount);
        setAggregates(currentAggregates);
        setLifecycle(nextLifecycle);
        setDiagnostics(error.diagnostics);
        setProviderState('CONNECTED');
        setUploadState(recalculationIncomplete
          ? 'ERROR'
          : error instanceof HealthSyncPostUploadRefreshError ? 'SYNCED' : 'PENDING');
        const locallyAvailableTypes = new Set(error.observations
          .filter((item) => !item.deleted)
          .map((item) => item.metricType));
        setQueryStates(Object.fromEntries(HEALTH_METRIC_REGISTRY.map((definition) => [
          definition.metricKey,
          locallyAvailableTypes.has(definition.backendCanonicalType) ? 'DATA_AVAILABLE' : 'NO_VISIBLE_DATA'
        ])));
        setMessage(recalculationIncomplete
          ? `${sourceName} data was uploaded, but score calculation did not complete. Local data remains available.`
          : error instanceof HealthSyncPostUploadRefreshError
          ? `${sourceName} data was uploaded. Account status will refresh automatically.`
          : `${sourceName} data is available locally. Upload is pending.`);
        if (error instanceof HealthSyncPostUploadRefreshError) {
          // The observation commit succeeded; refresh the independent Star Orb
          // projection instead of leaving Home on the strict canonical
          // methodology-pending fallback until the next app lifecycle event.
          void refreshRemoteSnapshot();
        }
      } else {
        const available = await adapter.isAvailable().catch(() => false);
        setProviderState(available ? 'ERROR' : 'UNAVAILABLE');
        setUploadState('ERROR');
        setQueryStates((current) => Object.fromEntries(Object.entries(current).map(([key, state]) => [key,
          state === 'QUERYING' ? 'ERROR' : state])));
        setMessage('Health data could not be read. Previous local data is safe.');
      }
    } finally {
      inFlight.current = false;
      if (refreshQueued.current) {
        refreshQueued.current = false;
        const nextOptions = queuedSyncOptions.current;
        queuedSyncOptions.current = {};
        setTimeout(() => void syncLocalMetricsRef.current?.(nextOptions), 0);
      }
    }
  }, [adapter, authSession, localScope, mergeLocalObservations, mergePresentationObservations, queueStorageReadinessRetry, refreshRemoteSnapshot, setSelectedDeviceId, setWellness, sourceName, status, storageReady, wellness]);
  syncLocalMetricsRef.current = syncLocalMetrics;

  const requestAccess = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setMessage(`Requesting ${sourceName} access…`);
    let access;
    try {
      // Native permission must remain available without a network connection.
      access = await adapter.requestAccess();
      setProviderState('CONNECTED');
      if (localScope) {
        await markLocalHealthProviderConnected(localScope);
      }
      forceBackfill.current = true;
    } catch {
      setProviderState('ACTION_REQUIRED');
      setMessage(`${sourceName} access requires your attention.`);
      inFlight.current = false;
      return;
    }
    try {
      const requested = [...adapter.getSupportedMetricRegistry()];
      await acceptWearableConsent(adapter.platform, requested);
      const installationId = await migrateLegacyHealthInstallationId().catch(getOrCreateHealthInstallationId);
      const connection = await reconcileWearableConnection({
        provider: adapter.platform,
        platform: adapter.platform === 'APPLE_HEALTH' ? 'IOS' : 'ANDROID',
        installationId,
        status: access.grantedScopes.length ? 'PARTIAL' : 'PERMISSION_REQUIRED',
        grantedScopes: adapter.platform === 'APPLE_HEALTH' ? [] : access.grantedScopes,
        backgroundSyncEnabled: access.grantedScopes.length > 0
      });
      connectionIdOverride.current = connection.id;
      if (access.grantedScopes.length) await registerWearableBackgroundSync({
        connectionId: connection.id, provider: adapter.platform, appId: adapter.appId
      });
    } catch {
      setUploadState('PENDING');
      setMessage(`${sourceName} access is ready. Account sync will resume when the connection returns.`);
    }
    inFlight.current = false;
    await syncLocalMetrics({ forceSourceBackfill: true });
    forceBackfill.current = false;
  }, [adapter, localScope, sourceName, syncLocalMetrics]);

  const markPermissionReviewStarted = useCallback(() => {
    awaitingPermissionReturn.current = true;
  }, []);

  const markHealthDashboardReady = useCallback(() => {
    if (!authSession || !localScope || !mounted.current || dashboardReadyScope.current === localScope) return;
    dashboardReadyScope.current = localScope;
    setStorageReadinessAttempt((attempt) => attempt + 1);
  }, [authSession, localScope]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    remoteRefreshGeneration.current += 1;
    starOrbRefreshGeneration.current += 1;
    syncGeneration.current += 1;
    const preserveSameAccount = shouldPreserveAccountScopedSnapshot(hydratedSnapshotScope.current, localScope);
    hydratedSnapshotScope.current = localScope;
    connectionIdOverride.current = null;
    if (!preserveSameAccount) {
      storageReadyScope.current = null;
      dashboardReadyScope.current = null;
      pendingStorageSyncOptions.current = { pending: false, options: {} };
      setStorageReady(false);
      setObservations([]);
      setPresentationObservations([]);
      setActivity([]);
      setQueryStates({});
      setErrors({});
      setPendingUploadCount(0);
      setUploadState('IDLE');
      setStatus(null);
      setMessage(null);
      setDiagnostics([]);
      setLifecycle({ lastHealthReadAtISO: null, lastSavedAtISO: null, lastUploadedAtISO: null, lastFullySyncedAtISO: null });
      setProviderState('AVAILABLE');
      setCanonicalIntelligence(null);
      setCandidateIntelligence(null);
      setAggregates([]);
    }
    setLocalHydrated(false);
    if (!bootstrapped || !localScope) return;
    let active = true;
    Promise.all([
      readLocalHealthBootstrapSnapshot(localScope),
      readLocalHealthPresentationObservations(localScope)
    ]).then(([snapshot, presentations]) => {
        if (!active || !mounted.current) return;
        setPendingUploadCount(snapshot.pendingUploadCount);
        if (snapshot.providerConnected) setProviderState('CONNECTED');
        if (snapshot.canonicalScoreSnapshot) setCanonicalIntelligence(markCanonicalSnapshotStale(snapshot.canonicalScoreSnapshot));
        setAggregates(snapshot.aggregates);
        setPresentationObservations(presentations.map((item, index) => toDto(item, 'local', index)));
        setLifecycle(snapshot.lifecycle);
        setLocalHydrated(true);
        // The account-scope transition invalidates every request started for
        // the previous generation. Start the authoritative remote refresh
        // only after that transition is complete so a successful Star Orb
        // response cannot be discarded while the longer native upload runs.
        void refreshRemoteSnapshot();
      })
      .catch(() => {
        if (!active || !mounted.current) return;
        setLocalHydrated(true);
        void refreshRemoteSnapshot();
      });
    return () => { active = false; };
  }, [authSession?.client.fiteatsyClientId, bootstrapped, localScope, mergeLocalObservations, refreshRemoteSnapshot]);

  useEffect(() => {
    if (!localHydrated || !localScope) return;
    const calculated = calculateCanonicalHealthIntelligenceFromAggregates(aggregates, {
      sleepTargetMinutes: onboarding?.sleepGoalHours == null ? null : onboarding.sleepGoalHours * 60,
      cycleApplicable: onboarding?.gender === 'Female'
    });
    setCanonicalIntelligence((current) => {
      if (current && hasCalculatedCanonicalScore(current) && !hasCalculatedCanonicalScore(calculated)) return current;
      return calculated;
    });
  }, [aggregates, localHydrated, localScope, onboarding?.gender, onboarding?.sleepGoalHours]);

  useEffect(() => {
    if (!storageReady || storageReadyScope.current !== localScope || !localScope || !canonicalIntelligence) return;
    void persistLocalCanonicalHealthSnapshot(localScope, canonicalIntelligence).catch(() => {
      // Retain the authoritative in-memory projection; the existing scoped
      // store and subsequent refreshes preserve its retry path.
    });
  }, [canonicalIntelligence, localScope, storageReady]);

  useEffect(() => {
    if (
      !localHydrated
      || !localScope
      || !authSession
      || storageReadyScope.current === localScope
      || !canPrepareHealthStorageAfterDashboard({
        dashboardReadyScope: dashboardReadyScope.current,
        localScope,
        appState: AppState.currentState
      })
    ) return;
    let active = true;
    // Dashboard mount and foreground state establish readiness. The existing
    // interaction queue now only avoids competing with Main's transition.
    const task = InteractionManager.runAfterInteractions(() => {
      void prepareStorageWhenIdle(localScope)
        .then(() => {
          if (!active || !mounted.current || currentSyncScope.current !== localScope) return;
          storageReadyScope.current = localScope;
          setStorageReady(true);
        })
        .catch(() => {
          if (!active || !mounted.current || currentSyncScope.current !== localScope) return;
          setUploadState('PENDING');
          setMessage('Health storage is preparing securely. Existing data remains protected.');
        });
    });
    return () => {
      active = false;
      task.cancel();
    };
  }, [authSession, localHydrated, localScope, prepareStorageWhenIdle, storageReadinessAttempt]);

  useEffect(()=>{
    if(!localHydrated||!storageReady||!localScope||!authSession||automaticallySyncedScope.current===localScope)return;
    automaticallySyncedScope.current=localScope;
    const pending = pendingStorageSyncOptions.current;
    pendingStorageSyncOptions.current = { pending: false, options: {} };
    if (pending.pending) void syncLocalMetrics(pending.options);
    else void syncLocalMetrics({liveOnly:true});
  },[authSession,localHydrated,localScope,storageReady,syncLocalMetrics]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      const now = Date.now();
      if (now - foregroundRefreshAt.current < 1_500) return;
      foregroundRefreshAt.current = now;
      const shouldBackfill = awaitingPermissionReturn.current || forceBackfill.current;
      awaitingPermissionReturn.current = false;
      if (!storageReady || storageReadyScope.current !== localScope) {
        queueStorageReadinessRetry({ forceSourceBackfill: shouldBackfill, liveOnly: !shouldBackfill });
        return;
      }
      void syncLocalMetrics({ forceSourceBackfill: shouldBackfill,liveOnly:!shouldBackfill });
    });
    return () => subscription.remove();
  }, [localScope, queueStorageReadinessRetry, storageReady, syncLocalMetrics]);

  const latestByMetric = useMemo(() => buildPresentedHealthObservations(observations,presentationObservations,aggregates),
    [aggregates,observations,presentationObservations]);
  const canonicalPresentedObservations = useMemo(() => [...latestByMetric.values()], [latestByMetric]);

  const metrics = useMemo<CanonicalHealthMetricState[]>(() => HEALTH_METRIC_REGISTRY.map((definition) => {
    const supported = adapter.platform === 'APPLE_HEALTH' ? Boolean(definition.appleHealthType) : Boolean(definition.healthConnectRecord);
    const observation = latestByMetric.get(definition.backendCanonicalType) ?? null;
    return {
      definition,
      sourcePlatform: adapter.platform,
      supported,
      // Never label a blank card as data available. Native completion state is
      // useful diagnostics, but presentation availability requires a value.
      queryState: observation ? 'DATA_AVAILABLE'
        : queryStates[definition.metricKey] === 'TIMEOUT' ? 'TIMEOUT'
        : queryStates[definition.metricKey] === 'ERROR' ? 'ERROR'
        : queryStates[definition.metricKey] === 'QUERYING' ? 'QUERYING' : 'NO_VISIBLE_DATA',
      observation,
      localRecordCount: observations.filter((item) => item.metricType === definition.backendCanonicalType).length,
      uploadState,
      errorClass: errors[definition.metricKey] ?? null
    };
  }), [adapter.platform, errors, latestByMetric, observations, queryStates, uploadState]);

  const platformStatus = adapter.platform === 'APPLE_HEALTH' ? status?.appleHealth : status?.healthConnect;
  return {
    providerState,
    providerLabel: providerStatusCopy(providerState),
    sourceName,
    platform: adapter.platform,
    metrics,
    availableMetricCount: countAvailableHealthMetrics(metrics),
    uploadState,
    status,
    // Consumers use the same canonical projection as the sync screen. Raw
    // HealthKit packets remain private pipeline input and must not leak into
    // Tracker/Home as partial packet values.
    observations: canonicalPresentedObservations,
    aggregates,
    lifecycle,
    platformStatus,
    activity,
    message,
    diagnostics,
    canonicalIntelligence,
    candidateIntelligence,
    localHydrated,
    pendingUploadCount,
    markHealthDashboardReady,
    refreshStarOrbSnapshot,
    syncLocalMetrics,
    requestAccess,
    markPermissionReviewStarted
  };
};

export type CanonicalHealthSyncSnapshot = ReturnType<typeof useCreateCanonicalHealthSyncCoordinator>;
const CanonicalHealthSyncContext = createContext<CanonicalHealthSyncSnapshot | null>(null);

export const CanonicalHealthSyncProvider = ({ children }: { children: React.ReactNode }) => {
  const value = useCreateCanonicalHealthSyncCoordinator();
  return React.createElement(CanonicalHealthSyncContext.Provider, { value }, children);
};

export const useCanonicalHealthSyncCoordinator = () => {
  const value = useContext(CanonicalHealthSyncContext);
  if (!value) throw new Error('useCanonicalHealthSyncCoordinator must be used inside CanonicalHealthSyncProvider');
  return value;
};
