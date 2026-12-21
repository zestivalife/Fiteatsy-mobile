import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { getAuthenticatedAccount, requireAuthenticatedAccount } from '../auth/auth.middleware.js';
import {
  HealthObservationRecord,
  countHealthObservations,
  ingestHealthObservations,
  listHealthObservations
} from './health-observations.repository.js';
import { ClientOwnershipContext } from '../platform/platform.types.js';
import { calculateCanonicalHealthScoreDays, calculateCanonicalHealthScoreWindow, calculateCanonicalHealthScores as calculateHealthScores } from '../intelligence/canonical-health-calculation-engine.js';
import {persistAggregateAssertions,enqueueHealthRecalculation} from '../intelligence/health-aggregate-assertions.repository.js';
import {aggregateDaily} from '../intelligence/health-aggregation-v1.js';
import {listDailyAggregates} from '../intelligence/health-aggregates.repository.js';
import { recalculateAndPersistStarOrb } from '../intelligence/star-orb-candidate.service.js';
import {listHealthObservationsForCalculation} from './health-observations.repository.js';
import { getCalculatedHealthResultSummary, upsertCalculatedHealthResults, type CalculatedHealthResultInput } from './calculated-health-results.repository.js';
import {
  acceptWearableConsent, commitWearableCheckpoint, completeWearableSyncRun,
  getActiveWearableConsent, listWearableConnections, listWearableCheckpoints, listWearableSyncRuns, startWearableSyncRun,
  resolveWearableProviderAuthority, upsertWearableConnection, withdrawWearableConsent, type WearableProvider
} from './wearable-platform.repository.js';
import { healthObservability } from './health-observability.js';

const observationSchema = z.object({
  metricType: z.string().trim().min(1).max(80),
  value: z.number().finite(),
  unit: z.string().trim().min(1).max(40),
  measuredAtISO: z.string().datetime(),
  sourceProvider: z.string().trim().min(1).max(80),
  sourceRecordId: z.string().trim().max(180).optional(),
  syncKey: z.string().trim().max(220).optional(),
  qualityStatus: z.enum(['accepted', 'estimated']).optional(),
  sourceMetadata: z.object({
    recordType: z.string().trim().max(80).optional(),
    sourceApplication: z.string().trim().max(180).optional(),
    sourceDevice: z.string().trim().max(180).optional(),
    startAtISO: z.string().datetime().optional(),
    endAtISO: z.string().datetime().optional(),
    originalValue: z.number().finite().optional(),
    originalUnit: z.string().trim().max(40).optional(),
    device: z.object({
      manufacturer: z.string().trim().max(120).optional(),
      model: z.string().trim().max(120).optional(),
      type: z.number().int().optional()
    }).optional(),
    recordingMethod: z.number().int().optional(),
    sleepStage: z.string().trim().max(40).optional(),
    measurementMethod: z.string().trim().max(40).optional(),
    sourceVersion: z.string().trim().max(120).optional(),
    sourceProductType: z.string().trim().max(180).optional(),
    canonicalFingerprint: z.string().trim().max(240).optional()
    ,workoutActivityType:z.union([z.number(),z.string().max(80)]).optional()
    ,workoutEnergyKcal:z.number().finite().nonnegative().optional()
    ,workoutDistanceMeters:z.number().finite().nonnegative().optional()
    ,workoutDurationSeconds:z.number().finite().nonnegative().optional()
  // Older accepted mobile builds persisted additional provenance-only keys in
  // the durable offline queue. Unknown metadata must not invalidate an entire
  // otherwise canonical batch; Zod strips those keys while every supported
  // scoring/provenance field above remains fully validated.
  }).strip().optional()
  ,startAtISO: z.string().datetime().nullable().optional()
  ,endAtISO: z.string().datetime().nullable().optional()
  ,timezoneOffsetMinutes: z.number().int().min(-840).max(840).nullable().optional()
  ,providerUpdatedAtISO: z.string().datetime().nullable().optional()
  ,providerVersion: z.string().trim().max(120).nullable().optional()
  ,deleted: z.boolean().optional()
});

const metricUnits: Record<string, ReadonlySet<string>> = {
  steps: new Set(['count']),
  sleep_minutes: new Set(['min']),
  resting_heart_rate: new Set(['bpm']),
  hrv_ms: new Set(['ms']),
  hrv_sdnn_ms: new Set(['ms']),
  hrv_rmssd_ms: new Set(['ms']),
  workout_minutes: new Set(['min']),
  active_minutes: new Set(['min']),
  active_energy: new Set(['kcal']),
  weight: new Set(['kg']),
  distance: new Set(['m']),
  hydration_ml: new Set(['ml']),
  stress_score: new Set(['score']),
  mindfulness_minutes: new Set(['min'])
  ,sleep_stage: new Set(['min'])
  ,sleep_core_minutes: new Set(['min'])
  ,sleep_deep_minutes: new Set(['min'])
  ,sleep_rem_minutes: new Set(['min'])
  ,sleep_awake_minutes: new Set(['min'])
  ,heart_rate: new Set(['bpm'])
  ,spo2: new Set(['pct'])
  ,respiratory_rate: new Set(['brpm'])
  ,provider_record_deletion: new Set(['deleted'])
};

const validateObservation = (observation: z.infer<typeof observationSchema>) => {
  const allowedUnits = metricUnits[observation.metricType];
  if (!allowedUnits) return 'UNSUPPORTED_METRIC';
  if (observation.deleted) return observation.sourceRecordId ? null : 'DELETION_REQUIRES_SOURCE_RECORD_ID';
  if (!allowedUnits.has(observation.unit)) return 'INVALID_UNIT';
  if (observation.value <= 0) return 'INVALID_VALUE';
  const measuredAt = Date.parse(observation.measuredAtISO);
  if (measuredAt > Date.now() + 5 * 60_000) return 'FUTURE_TIMESTAMP';
  const startAt = observation.sourceMetadata?.startAtISO ? Date.parse(observation.sourceMetadata.startAtISO) : null;
  const endAt = observation.sourceMetadata?.endAtISO ? Date.parse(observation.sourceMetadata.endAtISO) : null;
  if (startAt != null && endAt != null && endAt < startAt) return 'INVALID_INTERVAL';
  return null;
};

const batchSchema = z.object({
  observations: z.array(observationSchema).min(1).max(1000),
  recalculateIntelligence: z.boolean().optional().default(true)
});

const calculatedResultSchema = z.object({
  metricType: z.string().trim().min(1).max(80),
  healthDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodStartDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEndDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  value: z.number().finite().nullable(),
  unit: z.string().trim().min(1).max(40),
  aggregationMethod: z.string().trim().min(1).max(100),
  methodologyVersion: z.literal('HEALTH_AGGREGATION_V2'),
  aggregateVersion: z.literal('HEALTH_AGGREGATION_V2'),
  availabilityStatus: z.enum(['AVAILABLE', 'UNAVAILABLE']),
  inputCoverage: z.object({
    observationCount: z.number().int().nonnegative(),
    complete: z.boolean(),
    availableMetricTypes: z.array(z.string().trim().min(1).max(80)).max(40),
    missingMetricTypes: z.array(z.string().trim().min(1).max(80)).max(40)
  }).strip(),
  provenance: z.object({
    aggregateSource: z.enum(['HEALTHKIT_STATISTICS', 'CANONICAL_RAW_RECOMPUTATION']),
    sourcePriority: z.number().int().min(0).max(1_000),
    latestMeasuredAtISO: z.string().datetime().nullable()
  }).strip(),
  sourceProvider: z.enum(['apple_health', 'health_connect']),
  resultRevision: z.number().int().positive().max(2_147_483_647),
  calculatedAtISO: z.string().datetime(),
  idempotencyKey: z.string().trim().min(20).max(300)
}).superRefine((result, context) => {
  const allowedUnits = metricUnits[result.metricType];
  if (!allowedUnits) context.addIssue({ code: z.ZodIssueCode.custom, path: ['metricType'], message: 'UNSUPPORTED_METRIC' });
  else if (!allowedUnits.has(result.unit)) context.addIssue({ code: z.ZodIssueCode.custom, path: ['unit'], message: 'INVALID_UNIT' });
  if (result.availabilityStatus === 'AVAILABLE' && (result.value == null || result.value < 0)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'AVAILABLE_VALUE_REQUIRED' });
  }
  if (result.availabilityStatus === 'UNAVAILABLE' && result.value != null) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'UNAVAILABLE_VALUE_MUST_BE_NULL' });
  }
  if (result.periodStartDay > result.healthDay || result.periodEndDay < result.healthDay || result.periodStartDay > result.periodEndDay) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['periodStartDay'], message: 'INVALID_RESULT_PERIOD' });
  }
});

const calculatedResultBatchSchema = z.object({ results: z.array(calculatedResultSchema).min(1).max(500), timezone: z.string().trim().min(1).max(100).optional() });

export const healthRouter = Router();

const currentOwner = (account: ReturnType<typeof getAuthenticatedAccount>): ClientOwnershipContext => ({
  accountId: account.accountId,
  clientId: account.client.id
});

const shiftHealthDay = (healthDay: string, offset: number) =>
  new Date(Date.parse(`${healthDay}T12:00:00.000Z`) + offset * 86_400_000).toISOString().slice(0, 10);

const affectedHealthDays = (inputDays: string[]) => [...new Set(inputDays.flatMap((healthDay) =>
  Array.from({ length: 7 }, (_, offset) => shiftHealthDay(healthDay, offset - 6))))].sort();

const toObservationDto = (observation: HealthObservationRecord, fiteatsyClientId: string) => ({
  id: observation.id,
  fiteatsyClientId,
  metricType: observation.metricType,
  value: observation.value,
  unit: observation.unit,
  measuredAtISO: observation.measuredAtISO,
  sourceProvider: observation.sourceProvider,
  sourceRecordId: observation.sourceRecordId,
  syncKey: observation.syncKey,
  qualityStatus: observation.qualityStatus,
  createdAtISO: observation.createdAtISO,
  sourceMetadata: observation.sourceMetadata
  ,startAtISO: observation.startAtISO
  ,endAtISO: observation.endAtISO
  ,timezoneOffsetMinutes: observation.timezoneOffsetMinutes
  ,providerUpdatedAtISO: observation.providerUpdatedAtISO
  ,providerVersion: observation.providerVersion
});

const freshness = (iso: string | null) => {
  if (!iso) return 'NO_DATA';
  const age = Date.now() - Date.parse(iso);
  return age <= 36 * 60 * 60_000 ? 'FRESH' : age <= 7 * 86_400_000 ? 'STALE' : 'VERY_STALE';
};

healthRouter.use(requireAuthenticatedAccount);
healthRouter.use(healthObservability);

const providerSchema = z.enum(['APPLE_HEALTH', 'HEALTH_CONNECT']);
const connectionSchema = z.object({
  provider: providerSchema,
  platform: z.enum(['IOS', 'ANDROID']),
  installationId: z.string().trim().min(8).max(180),
  status: z.enum(['CONNECTED','PARTIAL','PERMISSION_REQUIRED','REVOKED','UNAVAILABLE','ERROR']),
  grantedScopes: z.array(z.string().trim().min(1).max(100)).max(40),
  backgroundSyncEnabled: z.boolean().optional()
});

healthRouter.post('/wearable-consents', async (req, res) => {
  const parsed = z.object({ provider: providerSchema, consentVersion: z.string().min(1).max(40),
    purposeVersion: z.string().min(1).max(40), requestedScopes: z.array(z.string()).max(40),
    acknowledgedPurposes: z.array(z.string()).min(1).max(20) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_WEARABLE_CONSENT', details: parsed.error.flatten() });
  const owner = currentOwner(getAuthenticatedAccount(req));
  const consent = await acceptWearableConsent(owner, { ...parsed.data, purposes: parsed.data.acknowledgedPurposes });
  return res.status(201).json({ id: consent.id, provider: consent.provider, status: consent.status, acceptedAt: consent.accepted_at });
});

healthRouter.put('/wearable-connection', async (req, res) => {
  const parsed = connectionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_WEARABLE_CONNECTION', details: parsed.error.flatten() });
  const owner = currentOwner(getAuthenticatedAccount(req));
  const consent = await getActiveWearableConsent(owner, parsed.data.provider);
  if (!consent) return res.status(403).json({ error: 'ACTIVE_WEARABLE_CONSENT_REQUIRED' });
  const connection = await upsertWearableConnection(owner, { consentId: consent.id, ...parsed.data });
  return res.status(200).json({ id: connection.id, provider: connection.provider, status: connection.status,
    grantedScopes: connection.granted_scopes, lastPermissionCheckAt: connection.last_permission_check_at });
});

healthRouter.post('/sync-runs', async (req, res) => {
  const parsed = z.object({ connectionId: z.string().min(1), provider: providerSchema,
    trigger: z.enum(['INITIAL_CONNECT','MANUAL','FOREGROUND_RESUME','BACKGROUND','RETRY']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_SYNC_RUN', details: parsed.error.flatten() });
  const run = await startWearableSyncRun(currentOwner(getAuthenticatedAccount(req)), parsed.data.connectionId,
    parsed.data.provider, parsed.data.trigger);
  return run ? res.status(201).json({ id: run.id, status: run.status, startedAt: run.started_at })
    : res.status(403).json({ error: 'ACTIVE_CONSENT_AND_CONNECTION_REQUIRED' });
});

healthRouter.patch('/sync-runs/:runId', async (req, res) => {
  const parsed = z.object({ status: z.enum(['SUCCESS','PARTIAL','FAILED']), recordsRead: z.number().int().nonnegative(),
    recordsUploaded: z.number().int().nonnegative(), recordsInserted: z.number().int().nonnegative(),
    recordsDuplicates: z.number().int().nonnegative(), recordsUpdated: z.number().int().nonnegative(),
    recordsDeleted: z.number().int().nonnegative(), errorStage: z.string().max(80).optional(),
    errorCode: z.string().max(100).optional(), safeErrorSummary: z.string().max(300).optional(), checkpointAfter: z.unknown().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_SYNC_RUN_RESULT', details: parsed.error.flatten() });
  const run = await completeWearableSyncRun(currentOwner(getAuthenticatedAccount(req)), req.params.runId, parsed.data);
  return run ? res.status(200).json({ id: run.id, status: run.status, completedAt: run.completed_at })
    : res.status(404).json({ error: 'SYNC_RUN_NOT_FOUND' });
});

healthRouter.put('/sync-checkpoints', async (req, res) => {
  const parsed = z.object({ connectionId: z.string().min(1), provider: providerSchema, metricScope: z.string().min(1).max(100),
    cursorValue: z.string().max(8000).optional(), anchorValue: z.string().max(8000).optional(), backfillComplete: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_SYNC_CHECKPOINT', details: parsed.error.flatten() });
  const checkpoint = await commitWearableCheckpoint(currentOwner(getAuthenticatedAccount(req)), parsed.data);
  return checkpoint ? res.status(200).json({ metricScope: checkpoint.metric_scope, committedAt: checkpoint.committed_at })
    : res.status(404).json({ error: 'CONNECTION_NOT_FOUND' });
});

healthRouter.get('/sync-checkpoints/:connectionId', async (req, res) => {
  const items = await listWearableCheckpoints(currentOwner(getAuthenticatedAccount(req)), req.params.connectionId);
  return res.status(200).json({ items: items.map((item) => ({ metricScope:item.metric_scope,cursorValue:item.cursor_value,
    anchorValue:item.anchor_value,backfillCompletedAt:item.backfill_completed_at,committedAt:item.committed_at })) });
});

healthRouter.get('/sync-runs', async (req, res) => {
  const limit = Math.max(1, Math.min(25, Number(req.query.limit || 10)));
  const items = await listWearableSyncRuns(currentOwner(getAuthenticatedAccount(req)), limit);
  return res.status(200).json({ items: items.map((item) => ({
    id:item.id,provider:item.provider,trigger:item.trigger,status:item.status,
    startedAtISO:new Date(item.started_at).toISOString(),
    completedAtISO:item.completed_at ? new Date(item.completed_at).toISOString() : null,
    metricsUpdated:Number(item.records_inserted ?? 0)+Number(item.records_updated ?? 0),
    duplicatesSkipped:Number(item.records_duplicates ?? 0),recordsDeleted:Number(item.records_deleted ?? 0),
    message:item.safe_error_summary ?? null
  })) });
});

healthRouter.delete('/wearable-consents/:provider', async (req, res) => {
  const provider = providerSchema.safeParse(req.params.provider);
  if (!provider.success) return res.status(400).json({ error: 'INVALID_PROVIDER' });
  await withdrawWearableConsent(currentOwner(getAuthenticatedAccount(req)), provider.data);
  return res.status(204).end();
});

healthRouter.post('/observations:batch', async (req, res) => {
  const parsed = batchSchema.safeParse(req.body);
  if (!parsed.success) {
    console.warn('HEALTH_OBSERVATION_BATCH_REJECTED', {
      reason: 'SCHEMA',
      fieldErrors: parsed.error.flatten().fieldErrors
    });
    return res.status(400).json({
      error: 'INVALID_OBSERVATION_BATCH',
      details: parsed.error.flatten()
    });
  }

  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  const invalid = parsed.data.observations
    .map((observation, index) => ({ index, reason: validateObservation(observation) }))
    .filter((item) => item.reason != null);
  if (invalid.length) {
    console.warn('HEALTH_OBSERVATION_BATCH_REJECTED', { reason: 'SEMANTIC', invalid });
    return res.status(400).json({ error: 'INVALID_HEALTH_OBSERVATION', details: invalid });
  }
  const providers = [...new Set(parsed.data.observations.map((item) => item.sourceProvider))];
  for (const provider of providers) {
    const governed = ['apple_health','apple-health'].includes(provider) ? 'APPLE_HEALTH'
      : ['health_connect','health-connect','google_health_connect'].includes(provider) ? 'HEALTH_CONNECT' : null;
    if (governed && !(await getActiveWearableConsent(owner, governed))) {
      return res.status(403).json({ error: 'ACTIVE_WEARABLE_CONSENT_REQUIRED', provider: governed });
    }
  }
  const result = await ingestHealthObservations(owner, parsed.data.observations);
  // A first sync is uploaded in bounded chunks. Recalculating the complete
  // intelligence model for every chunk makes the request path grow with both
  // history size and chunk count. The mobile coordinator performs one summary
  // refresh after the final chunk, so intermediate chunks can defer it.
  const healthDays = [...new Set(parsed.data.observations.map((item) => {
    const instant = item.endAtISO ?? item.sourceMetadata?.endAtISO ?? item.measuredAtISO;
    const offset = item.timezoneOffsetMinutes ?? 0;
    return new Date(Date.parse(instant) + offset * 60_000).toISOString().slice(0, 10);
  }))].sort();
  let scores: Awaited<ReturnType<typeof calculateHealthScores>> | null = null;
  try {
    // Recalculation is backend-owned. A client disappearing after a successful
    // upload cannot leave Consultant or server-derived projections stale.
    scores = await calculateHealthScores(owner, healthDays.at(-1));
  } catch (error) {
    await Promise.all(healthDays.map((day) => enqueueHealthRecalculation(
      owner,
      day,
      error instanceof Error ? error.message.slice(0, 100) : 'UPLOAD_RECALC_FAILED'
    )));
  }
  return res.status(200).json({
    accepted: result.accepted.length,
    duplicate: result.duplicate.length,
    rejected: result.rejected.length,
    updated: result.updated,
    deleted: result.deleted,
    items: result.accepted.map((item) => toObservationDto(item, account.client.fiteatsyClientId)),
    duplicates: result.duplicate,
    rejections: result.rejected,
    intelligence: scores ? {
      recalculated: true,
      scores: scores.map((score) => ({
        scoreType: score.scoreType,
        scoreValue: score.scoreValue,
        scoreStatus: score.scoreStatus,
        confidence: score.confidence,
        calculatedAtISO: score.calculatedAtISO
      }))
    } : null
  });
});

/**
 * Updated mobile clients keep source observations on-device and upload only
 * canonical daily calculated results. Legacy raw-observation ingestion above
 * remains available for already released clients.
 */
healthRouter.post('/calculated-results:batch', async (req, res, next) => {
  const parsed = calculatedResultBatchSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_CALCULATED_RESULT_BATCH', details: parsed.error.flatten() });
  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  const providers = [...new Set(parsed.data.results.map((item) => item.sourceProvider).filter((item): item is 'apple_health' | 'health_connect' => item != null))];
  for (const provider of providers) {
    const governed = provider === 'apple_health' ? 'APPLE_HEALTH' : 'HEALTH_CONNECT';
    if (!(await getActiveWearableConsent(owner, governed))) {
      return res.status(403).json({ error: 'ACTIVE_WEARABLE_CONSENT_REQUIRED', provider: governed });
    }
  }

  const inputDays = [...new Set(parsed.data.results.map((result) => result.healthDay))].sort();
  const healthDay = inputDays.at(-1)!;
  const recalculationDays = affectedHealthDays(inputDays);
  try {
    const persisted = await upsertCalculatedHealthResults(owner, parsed.data.results as CalculatedHealthResultInput[]);
    const scoreWindow = await calculateCanonicalHealthScoreDays(owner, recalculationDays);
    const starOrbWindows = await Promise.all(inputDays.map((day) => recalculateAndPersistStarOrb(owner, day, {
      tenantId: account.client.tenantId,
      timezone: parsed.data.timezone ?? 'UTC'
    })));
    const acknowledgements = [...persisted.accepted, ...persisted.updated]
      .map((item) => ({ idempotencyKey: item.idempotencyKey, resultRevision: item.resultRevision }));
    for (const item of persisted.duplicate) {
      const original = parsed.data.results.find((result) => result.metricType === item.metricType
        && result.healthDay === item.healthDay && result.resultRevision === item.resultRevision);
      if (original) acknowledgements.push({ idempotencyKey: original.idempotencyKey, resultRevision: original.resultRevision });
    }
    return res.status(200).json({
      accepted: persisted.accepted.length,
      updated: persisted.updated.length,
      duplicate: persisted.duplicate.length,
      rejected: 0,
      acknowledgements,
      recalculated: true,
      calculationVersion: 'HEALTH_INTELLIGENCE_V1',
      historyDaysRecalculated: scoreWindow.length,
      starOrbDaysPersisted: new Set(starOrbWindows.flatMap((window) => window.days.map((day) => day.healthDay))).size
    });
  } catch (originalError) {
    if (originalError instanceof Error && originalError.message === 'CALCULATED_RESULT_IDEMPOTENCY_CONFLICT') {
      return res.status(409).json({ error: originalError.message });
    }
    try {
      await Promise.all(recalculationDays.map((day) => enqueueHealthRecalculation(owner, day,
        originalError instanceof Error ? originalError.message.slice(0, 100) : 'CALCULATED_RESULT_SYNC_FAILED')));
    } catch (queueError) {
      console.error('CALCULATED_RESULT_RECALCULATION_ENQUEUE_FAILURE', {
        errorCode: queueError instanceof Error ? queueError.name.slice(0, 80) : 'UNKNOWN'
      });
    }
    return next(originalError);
  }
});

const aggregateAssertionSchema=z.object({healthDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),metricType:z.string().min(1).max(80),
  value:z.number().finite(),unit:z.string().min(1).max(40),aggregateVersion:z.literal('HEALTH_AGGREGATION_V2'),
  lineageHash:z.string().min(1).max(100),aggregateSource:z.enum(['HEALTHKIT_STATISTICS','CANONICAL_RAW_RECOMPUTATION']),
  rawLineageAvailable:z.boolean(),calculatedAtISO:z.string().datetime()});
healthRouter.post('/intelligence:recalculate', async (req,res,next)=>{
  const account=getAuthenticatedAccount(req);const owner=currentOwner(account);
  const parsed=z.object({healthDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),timezone:z.string().min(1).max(100).optional(),aggregateAssertions:z.array(aggregateAssertionSchema).max(500).optional()}).safeParse(req.body??{});
  if(!parsed.success)return res.status(400).json({error:'INVALID_HEALTH_RECALCULATION',details:parsed.error.flatten()});
  const healthDay=parsed.data.healthDay??new Date().toISOString().slice(0,10);
  try{const scoreWindow=await calculateCanonicalHealthScoreWindow(owner,healthDay,7);const scores=scoreWindow.at(-1)??[];const observations=await listHealthObservationsForCalculation(owner);
    const parity=parsed.data.aggregateAssertions?.length?await persistAggregateAssertions(owner,parsed.data.aggregateAssertions,aggregateDaily(observations)):[];
    const starOrb=await recalculateAndPersistStarOrb(owner,healthDay,{tenantId:account.client.tenantId,timezone:parsed.data.timezone??'UTC'});
    return res.status(200).json({recalculated:true,calculationVersion:'HEALTH_INTELLIGENCE_V1',scoreCount:scores.length,
      aggregateVersion:'HEALTH_AGGREGATION_V2',historyDaysRecalculated:scoreWindow.length,starOrbDaysPersisted:starOrb.days.length,parity,mismatchCount:parity.filter(item=>item.status==='MISMATCH').length});
  }catch(originalError){
    try{await enqueueHealthRecalculation(owner,healthDay,originalError instanceof Error?originalError.message.slice(0,100):'UNKNOWN');}
    catch(queueError){console.error('HEALTH_RECALCULATION_ENQUEUE_FAILURE',{errorCode:queueError instanceof Error?queueError.name.slice(0,80):'UNKNOWN'});}
    return next(originalError);
  }
});

healthRouter.get('/sync/status', async (req, res) => {
  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  const [observations, calculatedResultSummary] = await Promise.all([
    listHealthObservations(owner, { limit: 1000, offset: 0 }),
    getCalculatedHealthResultSummary(owner)
  ]);
  const bySource = observations.reduce<Record<string, {
    recordsSynced: number;
    lastSyncISO: string | null;
    latestMeasurementISO: string | null;
  }>>((acc, observation) => {
    const current = acc[observation.sourceProvider] ?? {
      recordsSynced: 0,
      lastSyncISO: null,
      latestMeasurementISO: null
    };
    current.recordsSynced += 1;
    if (!current.lastSyncISO || observation.createdAtISO > current.lastSyncISO) {
      current.lastSyncISO = observation.createdAtISO;
    }
    if (!current.latestMeasurementISO || observation.measuredAtISO > current.latestMeasurementISO) {
      current.latestMeasurementISO = observation.measuredAtISO;
    }
    acc[observation.sourceProvider] = current;
    return acc;
  }, {});
  const calculatedBySource = Object.fromEntries(calculatedResultSummary.map((item) => [item.sourceProvider ?? 'calculated_result', item]));

  const connections = await listWearableConnections(owner);
  const authorities = Object.fromEntries(await Promise.all((['APPLE_HEALTH','HEALTH_CONNECT'] as WearableProvider[])
    .map(async (provider) => [provider, await resolveWearableProviderAuthority(owner, provider)])));
  const statusFor = (provider: WearableProvider, ...sources: string[]) => {
    const connection = connections.find((item) => item.provider === provider);
    const authority = authorities[provider];
    const sourceStatus = sources
      .map((source) => bySource[source])
      .find((candidate) => candidate != null);
    const calculatedStatus = sources
      .map((source) => calculatedBySource[source])
      .find((candidate) => candidate != null) ?? null;
    const effectiveSourceStatus = sourceStatus ?? (calculatedStatus ? {
      recordsSynced: 0,
      calculatedResultsSynced: calculatedStatus.resultCount,
      lastSyncISO: calculatedStatus.lastCalculatedAtISO,
      latestMeasurementISO: calculatedStatus.latestHealthDay ? `${calculatedStatus.latestHealthDay}T23:59:59.000Z` : null
    } : null);
    if (!connection) {
      if (authority.decision !== 'WITHDRAWN' && effectiveSourceStatus) {
        return { status:'CONNECTED', connectionAuthority:'OBSERVATION_INFERRED', consentStatus:authority.consentStatus,
          currentOsPermissionVerified:false, freshness:freshness(effectiveSourceStatus.latestMeasurementISO), ...effectiveSourceStatus };
      }
      return {
        status: authority.decision === 'WITHDRAWN' ? 'REVOKED' : 'NOT_CONNECTED',
        connectionAuthority: authority.decision,
        consentStatus: authority.consentStatus,
        currentOsPermissionVerified: false,
        lastSyncISO: null,
        latestMeasurementISO: null,
        recordsSynced: 0
      };
    }
    return {
      connectionId: connection.id,
      status: connection.consent_status === 'ACTIVE' ? connection.status : 'REVOKED',
      connectionAuthority: 'DURABLE_CONNECTION',
      currentOsPermissionVerified: connection.status === 'CONNECTED' || connection.status === 'PARTIAL',
      consentStatus: connection.consent_status,
      grantedScopes: connection.granted_scopes,
      lastAttemptISO: connection.last_sync_attempt_at,
      lastSuccessISO: connection.last_successful_sync_at,
      backgroundSyncEnabled: connection.background_sync_enabled,
      lastErrorCode: connection.last_error_code,
      freshness: freshness(effectiveSourceStatus?.latestMeasurementISO ?? null),
      ...(effectiveSourceStatus ?? { lastSyncISO: null, latestMeasurementISO: null, recordsSynced: 0 })
    };
  };

  const appleHealth = statusFor('APPLE_HEALTH','apple_health', 'apple-health');
  const healthConnect = statusFor('HEALTH_CONNECT','health_connect', 'health-connect', 'google_health_connect');

  return res.status(200).json({
    fiteatsyClientId: account.client.fiteatsyClientId,
    overallStatus: [appleHealth.status, healthConnect.status].some((status) => status === 'CONNECTED' || status === 'PARTIAL')
      ? 'CONNECTED' : 'NOT_CONNECTED',
    lastSyncISO: [...observations.map((observation) => observation.createdAtISO), ...calculatedResultSummary.map((item) => item.lastCalculatedAtISO).filter((item): item is string => item != null)]
      .reduce<string | null>((latest, value) => latest == null || value > latest ? value : latest, null),
    latestMeasurementISO: observations[0]?.measuredAtISO ?? null,
    recordsSynced: observations.length,
    appleHealth,
    healthConnect,
    sources: bySource,
    calculatedResults: calculatedResultSummary
  });
});

healthRouter.get('/observations', async (req, res) => {
  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const metricType = typeof req.query.metricType === 'string' && req.query.metricType.trim() ? req.query.metricType.trim() : undefined;
  const [items, total] = await Promise.all([
    listHealthObservations(owner, { metricType, limit, offset }),
    countHealthObservations(owner, metricType)
  ]);
  return res.status(200).json({
    total,
    limit,
    offset,
    items: items.map((item) => toObservationDto(item, account.client.fiteatsyClientId))
  });
});

healthRouter.get('/aggregates', async (req, res) => {
  const account = getAuthenticatedAccount(req); const owner = currentOwner(account);
  const days = Math.max(1, Math.min(90, Number(req.query.days || 30)));
  const rows = await listDailyAggregates(owner, days);
  return res.status(200).json({ days, aggregateVersion:'HEALTH_AGGREGATION_V2', items:rows.map((row) => ({
    metricType:row.metric,localDay:row.date,value:row.value,unit:row.unit,method:row.method,
    freshness:row.freshness,lineageHash:row.lineageHash
  })) });
});

healthRouter.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  // The correlation header is already attached by healthObservability. Never
  // expose database/provider errors or clinical payload fragments to clients.
  console.error('HEALTH_API_FAILURE', { correlationId:res.getHeader('X-Correlation-Id'),
    errorCode:error instanceof Error ? error.name.slice(0,80) : 'UNKNOWN' });
  return res.status(500).json({ error:'HEALTH_OPERATION_FAILED', message:'The health operation could not be completed.' });
});
