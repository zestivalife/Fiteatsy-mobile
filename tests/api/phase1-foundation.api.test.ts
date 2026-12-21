import test from 'node:test';
import assert from 'node:assert/strict';
import { authHeaders, createAuthenticatedSession } from '../helpers/auth.js';
import { deleteRequest, getJson, postJson } from '../helpers/http.js';
import { resetTestState, startTestServer } from '../helpers/testServer.js';
import {
  createBiomarkerObservation,
  upsertBiomarker
} from '../../backend/src/modules/biomarkers/biomarkers.repository.js';
import { getClientByAccountUserId } from '../../backend/src/modules/client/client.repository.js';
import { ingestHealthObservations } from '../../backend/src/modules/health/health-observations.repository.js';
import { pool } from '../../backend/src/db/pool.js';
import {
  claimPendingHealthRecalculations,
  enqueueHealthRecalculation
} from '../../backend/src/modules/intelligence/health-aggregate-assertions.repository.js';
import { processPendingHealthRecalculations } from '../../backend/src/jobs/process-health-recalculations.js';

let server: Awaited<ReturnType<typeof startTestServer>>;

test.before(async () => {
  server = await startTestServer();
});

test.after(async () => {
  await server.close();
});

test.beforeEach(async () => {
  await resetTestState();
});

const grantHealthConnectConsent = async (token: string) => {
  const consent = await postJson(server.baseUrl, '/v1/health/wearable-consents', {
    provider: 'HEALTH_CONNECT',
    consentVersion: 'wearable-consent-v1',
    purposeVersion: 'wearable-purpose-v1',
    requestedScopes: ['steps', 'sleep', 'heart_rate', 'hrv'],
    acknowledgedPurposes: ['wellness_insights', 'consultant_care']
  }, { headers: authHeaders(token) });
  assert.equal(consent.response.status, 201);
};

test('new wearable ingestion requires explicit product consent', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  const response = await postJson(server.baseUrl, '/v1/health/observations:batch', { observations: [{
    metricType:'steps', value:1000, unit:'count', measuredAtISO:new Date().toISOString(),
    sourceProvider:'health_connect', sourceRecordId:'unconsented-new-record'
  }] }, { headers:authHeaders(session.token) });
  assert.equal(response.response.status, 403);
  assert.equal(response.body.error, 'ACTIVE_WEARABLE_CONSENT_REQUIRED');
});

test('explicit withdrawal overrides historical-observation compatibility', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  const client = await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  await ingestHealthObservations({ accountId:session.current.body.accountId, clientId:client.id }, [{
    metricType:'steps', value:1200, unit:'count', measuredAtISO:new Date().toISOString(),
    sourceProvider:'health_connect', sourceRecordId:'legacy-before-withdrawal'
  }]);
  await grantHealthConnectConsent(session.token);
  const withdrawn = await deleteRequest(server.baseUrl, '/v1/health/wearable-consents/HEALTH_CONNECT', {
    headers:authHeaders(session.token)
  });
  assert.equal(withdrawn.response.status, 204);
  const rejected = await postJson(server.baseUrl, '/v1/health/observations:batch', { observations: [{
    metricType:'steps', value:1300, unit:'count', measuredAtISO:new Date().toISOString(),
    sourceProvider:'health_connect', sourceRecordId:'after-withdrawal'
  }] }, { headers:authHeaders(session.token) });
  assert.equal(rejected.response.status, 403);
  const status = await getJson(server.baseUrl, '/v1/health/sync/status', { headers:authHeaders(session.token) });
  assert.equal(status.body.overallStatus, 'NOT_CONNECTED');
  assert.equal(status.body.healthConnect.status, 'REVOKED');
});

test('POST /v1/health/observations:batch persists client-owned observations and deduplicates sync keys', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  await grantHealthConnectConsent(session.token);
  const payload = {
    observations: [
      {
        metricType: 'steps',
        value: 8400,
        unit: 'count',
        measuredAtISO: '2026-08-04T06:00:00.000Z',
        sourceProvider: 'health-connect',
        sourceRecordId: 'hc-steps-1',
        syncKey: 'hc-steps-1'
      },
      {
        metricType: 'steps',
        value: 8400,
        unit: 'count',
        measuredAtISO: '2026-08-04T06:00:00.000Z',
        sourceProvider: 'health-connect',
        sourceRecordId: 'hc-steps-1',
        syncKey: 'hc-steps-1'
      }
    ]
  };

  const ingested = await postJson(server.baseUrl, '/v1/health/observations:batch', payload, {
    headers: authHeaders(session.token)
  });
  assert.equal(ingested.response.status, 200);
  assert.equal(ingested.body.accepted, 1);
  assert.equal(ingested.body.duplicate, 1);

  const listed = await getJson(server.baseUrl, '/v1/health/observations?metricType=steps', {
    headers: authHeaders(session.token)
  });
  assert.equal(listed.response.status, 200);
  assert.equal(listed.body.total, 1);
  assert.equal(listed.body.items[0].metricType, 'steps');
  assert.equal(listed.body.items[0].fiteatsyClientId, session.current.body.client.fiteatsyClientId);
  assert.equal(listed.body.items[0].clientId, undefined);
  assert.equal(listed.body.items[0].userId, undefined);
});

test('POST /v1/health/calculated-results:batch persists client-owned daily results without raw observations and orders corrections by revision', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  await grantHealthConnectConsent(session.token);
  const headers = authHeaders(session.token);
  const base = {
    metricType: 'steps', healthDay: '2026-12-14', periodStartDay: '2026-12-14', periodEndDay: '2026-12-14',
    unit: 'count', aggregationMethod: 'DAILY_SUM', methodologyVersion: 'HEALTH_AGGREGATION_V2',
    aggregateVersion: 'HEALTH_AGGREGATION_V2', availabilityStatus: 'AVAILABLE',
    inputCoverage: { observationCount: 4, complete: true, availableMetricTypes: ['steps'], missingMetricTypes: [] },
    provenance: { aggregateSource: 'CANONICAL_RAW_RECOMPUTATION', sourcePriority: 500, latestMeasuredAtISO: '2026-12-14T17:00:00.000Z' },
    sourceProvider: 'health_connect', calculatedAtISO: '2026-12-14T18:00:00.000Z'
  };
  const first = await postJson(server.baseUrl, '/v1/health/calculated-results:batch', {
    results: [{ ...base, value: 6700, resultRevision: 1, idempotencyKey: 'calculated-health-result:steps:2026-12-14:1' }]
  }, { headers });
  assert.equal(first.response.status, 200);
  assert.equal(first.body.accepted, 1);
  assert.equal(first.body.updated, 0);
  assert.deepEqual(first.body.acknowledgements, [{ idempotencyKey: 'calculated-health-result:steps:2026-12-14:1', resultRevision: 1 }]);

  const repeated = await postJson(server.baseUrl, '/v1/health/calculated-results:batch', {
    results: [{ ...base, value: 6700, resultRevision: 1, idempotencyKey: 'calculated-health-result:steps:2026-12-14:1' }]
  }, { headers });
  assert.equal(repeated.response.status, 200);
  assert.equal(repeated.body.duplicate, 1);

  const corrected = await postJson(server.baseUrl, '/v1/health/calculated-results:batch', {
    results: [{ ...base, value: 7200, resultRevision: 2, calculatedAtISO: '2026-12-14T18:05:00.000Z', idempotencyKey: 'calculated-health-result:steps:2026-12-14:2' }]
  }, { headers });
  assert.equal(corrected.response.status, 200);
  assert.equal(corrected.body.updated, 1);

  const client = await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  const stored = await pool.query(`select value,result_revision,input_coverage,provenance from calculated_health_results
    where client_id=$1 and metric_type='steps' and health_day='2026-12-14'`, [client.id]);
  assert.equal(stored.rows.length, 1);
  assert.equal(Number(stored.rows[0].value), 7200);
  assert.equal(Number(stored.rows[0].result_revision), 2);
  assert.equal(stored.rows[0].input_coverage.observationCount, 4);
  assert.equal(stored.rows[0].provenance.aggregateSource, 'CANONICAL_RAW_RECOMPUTATION');
  assert.equal(Number((await pool.query(`select count(*)::int as count from health_observations where client_id=$1`, [client.id])).rows[0].count), 0);
});

test('calculated-result precedence uses calculation freshness across devices and rejects conflicting idempotency content', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  await grantHealthConnectConsent(session.token);
  const headers = authHeaders(session.token);
  const base = {
    metricType: 'steps', healthDay: '2026-12-15', periodStartDay: '2026-12-15', periodEndDay: '2026-12-15',
    unit: 'count', aggregationMethod: 'DAILY_SUM', methodologyVersion: 'HEALTH_AGGREGATION_V2',
    aggregateVersion: 'HEALTH_AGGREGATION_V2', availabilityStatus: 'AVAILABLE',
    inputCoverage: { observationCount: 1, complete: true, availableMetricTypes: ['steps'], missingMetricTypes: [] },
    provenance: { aggregateSource: 'CANONICAL_RAW_RECOMPUTATION', sourcePriority: 500, latestMeasuredAtISO: '2026-12-15T17:00:00.000Z' },
    sourceProvider: 'health_connect', calculatedAtISO: '2026-12-15T18:00:00.000Z'
  };
  const initial = await postJson(server.baseUrl, '/v1/health/calculated-results:batch', {
    results: [{ ...base, value: 7000, resultRevision: 7, idempotencyKey: 'calculated-health-result:cross-device:7' }]
  }, { headers });
  assert.equal(initial.response.status, 200);
  const replacement = await postJson(server.baseUrl, '/v1/health/calculated-results:batch', {
    results: [{ ...base, value: 7200, resultRevision: 1, calculatedAtISO: '2026-12-15T19:00:00.000Z', idempotencyKey: 'calculated-health-result:cross-device:1' }]
  }, { headers });
  assert.equal(replacement.response.status, 200);
  assert.equal(replacement.body.updated, 1);
  const conflict = await postJson(server.baseUrl, '/v1/health/calculated-results:batch', {
    results: [{ ...base, value: 7300, resultRevision: 1, calculatedAtISO: '2026-12-15T19:00:00.000Z', idempotencyKey: 'calculated-health-result:cross-device:1' }]
  }, { headers });
  assert.equal(conflict.response.status, 409);
  assert.equal(conflict.body.error, 'CALCULATED_RESULT_IDEMPOTENCY_CONFLICT');
  const nullProvider = await postJson(server.baseUrl, '/v1/health/calculated-results:batch', {
    results: [{ ...base, value: 7400, sourceProvider: null, resultRevision: 2, idempotencyKey: 'calculated-health-result:cross-device:2' }]
  }, { headers });
  assert.equal(nullProvider.response.status, 400);
});

test('health ingestion preserves derived identities, rejects stale corrections and serializes concurrent retries', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  await grantHealthConnectConsent(session.token);
  const headers = authHeaders(session.token);
  const base = { unit:'min',measuredAtISO:'2026-11-16T23:00:00.000Z',sourceProvider:'health_connect',
    sourceRecordId:'sleep-session-integrity-1',providerUpdatedAtISO:'2026-11-17T00:00:00.000Z',providerVersion:'2' };
  const derived = await postJson(server.baseUrl,'/v1/health/observations:batch',{observations:[
    {...base,metricType:'sleep_deep_minutes',value:60,syncKey:'hc:sleep:1:deep'},
    {...base,metricType:'sleep_deep_minutes',value:30,syncKey:'hc:sleep:1:deep:second-stage'}
  ]},{headers});
  assert.equal(derived.response.status,200);
  assert.equal(derived.body.accepted,2);

  const stale = await postJson(server.baseUrl,'/v1/health/observations:batch',{observations:[
    {...base,metricType:'sleep_deep_minutes',value:5,syncKey:'hc:sleep:1:deep',
      providerUpdatedAtISO:'2026-11-16T23:59:00.000Z',providerVersion:'1'}
  ]},{headers});
  assert.equal(stale.body.updated,0);
  assert.equal(stale.body.duplicate,1);

  const concurrent = await Promise.all(Array.from({length:8},()=>postJson(server.baseUrl,'/v1/health/observations:batch',{
    observations:[{metricType:'heart_rate',value:72,unit:'bpm',measuredAtISO:'2026-11-17T00:01:00.000Z',
      sourceProvider:'health_connect',sourceRecordId:'concurrent-heart-1',syncKey:'hc:heart:concurrent-1',
      providerUpdatedAtISO:'2026-11-17T00:01:00.000Z',providerVersion:'1'}]
  },{headers})));
  assert.equal(concurrent.reduce((sum,item)=>sum+Number(item.body.accepted),0),1);
  assert.equal(concurrent.reduce((sum,item)=>sum+Number(item.body.duplicate),0),7);
  const history = await getJson(server.baseUrl,'/v1/health/observations?metricType=sleep_deep_minutes&limit=20',{headers});
  assert.deepEqual(history.body.items.map((item:{value:number})=>item.value).sort((a:number,b:number)=>a-b),[30,60]);
});

test('health ingestion rolls back the complete transaction after a partial-write failure and blocks deletion replay', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  const client = await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  const owner={accountId:session.current.body.accountId,clientId:client.id};
  const circular:Record<string,unknown>={}; circular.self=circular;
  await assert.rejects(ingestHealthObservations(owner,[
    {metricType:'steps',value:100,unit:'count',measuredAtISO:'2026-11-17T01:00:00.000Z',sourceProvider:'health_connect',
      sourceRecordId:'rollback-1',syncKey:'rollback-1'},
    {metricType:'steps',value:200,unit:'count',measuredAtISO:'2026-11-17T01:01:00.000Z',sourceProvider:'health_connect',
      sourceRecordId:'rollback-2',syncKey:'rollback-2',sourceMetadata:circular}
  ]));
  assert.equal(Number((await pool.query(`select count(*) as count from health_observations where client_id=$1 and sync_key like 'rollback-%'`,[client.id])).rows[0].count),0);

  const original={metricType:'steps',value:500,unit:'count',measuredAtISO:'2026-11-17T02:00:00.000Z',sourceProvider:'health_connect',
    sourceRecordId:'deleted-replay-1',syncKey:'deleted-replay-1',providerUpdatedAtISO:'2026-11-17T02:00:00.000Z',providerVersion:'4'};
  await ingestHealthObservations(owner,[original]);
  await ingestHealthObservations(owner,[{...original,metricType:'provider_record_deletion',value:0,unit:'deleted',
    syncKey:'deleted:replay-1',deleted:true,providerUpdatedAtISO:'2026-11-17T02:05:00.000Z',providerVersion:'5'}]);
  const replay=await ingestHealthObservations(owner,[original]);
  assert.equal(replay.accepted.length,0);
  assert.equal(replay.duplicate.length,1);
  assert.equal(Number((await pool.query(`select count(*) as count from health_observations where client_id=$1 and source_record_id='deleted-replay-1' and deleted_at is null`,[client.id])).rows[0].count),0);
});

test('local aggregate assertions traverse authenticated upload and backend canonical recomputation with parity',async()=>{
  const session=await createAuthenticatedSession(server.baseUrl);
  await grantHealthConnectConsent(session.token);
  const measuredAtISO='2026-09-14T08:00:00.000Z';
  const upload=await postJson(server.baseUrl,'/v1/health/observations:batch',{observations:[{
    metricType:'steps',value:1200,unit:'count',measuredAtISO,sourceProvider:'health_connect',
    sourceRecordId:'parity-steps-1',syncKey:'parity-steps-1',timezoneOffsetMinutes:330
  }]},{headers:authHeaders(session.token)});
  assert.equal(upload.response.status,200);
  const parity=await postJson(server.baseUrl,'/v1/health/intelligence:recalculate',{
    healthDay:'2026-09-14',aggregateAssertions:[{healthDay:'2026-09-14',metricType:'steps',value:1200,
      unit:'count',aggregateVersion:'HEALTH_AGGREGATION_V2',lineageHash:'local-lineage-parity-1',
      aggregateSource:'CANONICAL_RAW_RECOMPUTATION',rawLineageAvailable:true,calculatedAtISO:new Date().toISOString()}]
  },{headers:authHeaders(session.token)});
  assert.equal(parity.response.status,200);
  assert.equal(parity.body.aggregateVersion,'HEALTH_AGGREGATION_V2');
  assert.equal(parity.body.mismatchCount,0);
  assert.equal(parity.body.parity[0].status,'MATCH');
  assert.equal(parity.body.parity[0].localValue,1200);
  assert.equal(parity.body.parity[0].backendValue,1200);
});

test('durable failed-upload recalculation queue is atomically claimed, drained, and does not run twice',async()=>{
  const session=await createAuthenticatedSession(server.baseUrl);
  const client=await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  const owner={accountId:session.current.body.accountId,clientId:client.id};
  await enqueueHealthRecalculation(owner,'2026-09-14','SYNTHETIC_TRANSIENT_FAILURE');
  const first=await processPendingHealthRecalculations();
  const second=await processPendingHealthRecalculations();
  assert.deepEqual(first,{claimed:1,succeeded:1,failed:0});
  assert.deepEqual(second,{claimed:0,succeeded:0,failed:0});
  const queue=await pool.query(`select status,completed_at from health_intelligence_recalculation_queue
    where client_id=$1 and health_day=$2`,[client.id,'2026-09-14']);
  assert.equal(queue.rows.length,1);
  assert.equal(queue.rows[0].status,'SUCCEEDED');
  assert.ok(queue.rows[0].completed_at);
  const scores=await pool.query(`select count(*)::int as count from health_scores where client_id=$1
    and calculation_version='HEALTH_INTELLIGENCE_V1'`,[client.id]);
  assert.equal(scores.rows[0].count,9);
});

test('recalculation claiming skips ambiguous historical states without blocking unrelated work',async()=>{
  const session=await createAuthenticatedSession(server.baseUrl);
  const client=await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  const owner={accountId:session.current.body.accountId,clientId:client.id};
  await enqueueHealthRecalculation(owner,'2026-09-15','INITIAL_ATTEMPT');
  await pool.query(`update health_intelligence_recalculation_queue set status='RUNNING'
    where client_id=$1 and health_day=$2 and status='PENDING'`,[client.id,'2026-09-15']);
  await enqueueHealthRecalculation(owner,'2026-09-15','RETRY_WHILE_RUNNING');
  await enqueueHealthRecalculation(owner,'2026-09-16','UNRELATED_RECALCULATION');
  await enqueueHealthRecalculation(owner,'2026-09-17','INITIAL_FAILED_ATTEMPT');
  await pool.query(`update health_intelligence_recalculation_queue set status='FAILED',completed_at=now()
    where client_id=$1 and health_day=$2 and status='PENDING'`,[client.id,'2026-09-17']);
  await enqueueHealthRecalculation(owner,'2026-09-17','RETRY_AFTER_FAILURE');

  const claimed=await claimPendingHealthRecalculations(10);
  assert.equal(claimed.length,2);
  assert.deepEqual(claimed.map((item) => item.healthDay),['2026-09-16','2026-09-17']);
  assert.equal(claimed[0].clientId,client.id);
  const blocked=await pool.query(`select status from health_intelligence_recalculation_queue
    where client_id=$1 and health_day=$2 order by status`,[client.id,'2026-09-15']);
  assert.deepEqual(blocked.rows.map(row=>row.status),['PENDING','RUNNING']);
});

test('health ingestion preserves Health Connect provenance and rejects unsafe observations atomically', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  await grantHealthConnectConsent(session.token);
  const measuredAtISO = new Date(Date.now() - 60_000).toISOString();
  const valid = await postJson(server.baseUrl, '/v1/health/observations:batch', {
    observations: [{
      metricType: 'weight',
      value: 71.4,
      unit: 'kg',
      measuredAtISO,
      sourceProvider: 'health_connect',
      sourceRecordId: 'hc-weight-record-1',
      syncKey: 'health_connect:Weight:com.example.scale:hc-weight-record-1',
      sourceMetadata: {
        recordType: 'Weight',
        sourceApplication: 'com.example.scale',
        originalValue: 71.4,
        originalUnit: 'kg',
        device: { manufacturer: 'Synthetic QA', model: 'Scale', type: 3 },
        recordingMethod: 2
      }
    }]
  }, { headers: authHeaders(session.token) });
  assert.equal(valid.response.status, 200);
  assert.equal(valid.body.accepted, 1);
  assert.equal(valid.body.items[0].sourceMetadata.sourceApplication, 'com.example.scale');
  assert.equal(valid.body.items[0].sourceMetadata.device.model, 'Scale');

  const syncStatus = await getJson(server.baseUrl, '/v1/health/sync/status', {
    headers: authHeaders(session.token)
  });
  assert.equal(syncStatus.response.status, 200);
  assert.equal(syncStatus.body.lastSyncISO, valid.body.items[0].createdAtISO);
  assert.equal(syncStatus.body.latestMeasurementISO, valid.body.items[0].measuredAtISO);
  assert.equal(syncStatus.body.healthConnect.lastSyncISO, valid.body.items[0].createdAtISO);
  assert.equal(syncStatus.body.healthConnect.latestMeasurementISO, valid.body.items[0].measuredAtISO);
  assert.equal(syncStatus.body.healthConnect.connectionAuthority, 'OBSERVATION_INFERRED');
  assert.equal(syncStatus.body.healthConnect.consentStatus, 'ACTIVE');
  assert.equal(syncStatus.body.healthConnect.currentOsPermissionVerified, false);

  for (const observation of [
    { metricType: 'unknown_metric', value: 1, unit: 'count', measuredAtISO },
    { metricType: 'steps', value: 1, unit: 'kg', measuredAtISO },
    { metricType: 'steps', value: 0, unit: 'count', measuredAtISO },
    { metricType: 'steps', value: 1, unit: 'count', measuredAtISO: new Date(Date.now() + 60 * 60_000).toISOString() },
    {
      metricType: 'sleep_minutes', value: 30, unit: 'min', measuredAtISO,
      sourceMetadata: { startAtISO: new Date(Date.now() - 60_000).toISOString(), endAtISO: new Date(Date.now() - 120_000).toISOString() }
    }
  ]) {
    const response = await postJson(server.baseUrl, '/v1/health/observations:batch', {
      observations: [{ sourceProvider: 'health_connect', ...observation }]
    }, { headers: authHeaders(session.token) });
    assert.equal(response.response.status, 400);
    assert.equal(response.body.error, 'INVALID_HEALTH_OBSERVATION');
  }
});

test('GET /v1/biomarkers and /v1/biomarkers/history return client-owned biomarker data', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  const client = await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  const owner = { accountId: session.current.body.accountId, clientId: client.id };
  const biomarker = await upsertBiomarker(owner, {
    canonicalName: 'HbA1c',
    aliases: ['Glycated Hemoglobin'],
    category: 'Metabolic',
    standardUnit: '%'
  });
  await createBiomarkerObservation(owner, {
    biomarkerId: biomarker.id,
    value: 5.8,
    unit: '%',
    testDate: '2026-08-04',
    confidence: 0.98,
    validationStatus: 'validated'
  });

  const biomarkers = await getJson(server.baseUrl, '/v1/biomarkers', {
    headers: authHeaders(session.token)
  });
  assert.equal(biomarkers.response.status, 200);
  assert.equal(biomarkers.body.total, 1);

  const history = await getJson(server.baseUrl, '/v1/biomarkers/history', {
    headers: authHeaders(session.token)
  });
  assert.equal(history.response.status, 200);
  assert.equal(history.body.items[0].fiteatsyClientId, session.current.body.client.fiteatsyClientId);
  assert.equal(history.body.items[0].clientId, undefined);
  assert.equal(history.body.items[0].userId, undefined);
});

test('GET /v1/intelligence/scores exposes only traceable canonical scores without legacy fallbacks', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  await grantHealthConnectConsent(session.token);
  const controlledNowMs = Date.now();
  const recentMeasuredAtISO = new Date(controlledNowMs - 60_000).toISOString();
  const recentTestDate = new Date(controlledNowMs - 60_000).toISOString().slice(0, 10);
  const client = await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  const owner = { accountId: session.current.body.accountId, clientId: client.id };
  const biomarker = await upsertBiomarker(owner, {
    canonicalName: 'Vitamin D',
    aliases: ['25-OH Vitamin D'],
    category: 'Nutrition',
    standardUnit: 'ng/mL'
  });
  await createBiomarkerObservation(owner, {
    biomarkerId: biomarker.id,
    value: 34,
    unit: 'ng/mL',
    testDate: recentTestDate,
    confidence: 0.9,
    validationStatus: 'validated',
    referenceRange: '30-100'
  });
  await postJson(server.baseUrl, '/v1/health/observations:batch', {
    observations: [
      {
        metricType: 'steps',
        value: 9200,
        unit: 'count',
        measuredAtISO: recentMeasuredAtISO,
        sourceProvider: 'health-connect',
        sourceRecordId: 'hc-score-steps-1',
        syncKey: 'hc-score-steps-1'
      },
      {
        metricType: 'sleep_minutes',
        value: 430,
        unit: 'min',
        measuredAtISO: recentMeasuredAtISO,
        sourceProvider: 'health-connect',
        sourceRecordId: 'hc-score-sleep-1',
        syncKey: 'hc-score-sleep-1'
      }
    ]
  }, {
    headers: authHeaders(session.token)
  });

  const scores = await getJson(server.baseUrl, '/v1/intelligence/scores', {
    headers: authHeaders(session.token)
  });
  assert.equal(scores.response.status, 200);
  const scoreTypes = scores.body.items.map((item: { scoreType: string }) => item.scoreType).sort();
  assert.deepEqual(scoreTypes, [
    'activity', 'calm', 'cycle', 'health_intelligence', 'nutrition',
    'overall', 'recovery', 'sleep', 'stress_recovery'
  ]);
  const scoreStatuses = Object.fromEntries(
    scores.body.items.map((item: { scoreType: string; scoreStatus: string }) => [item.scoreType, item.scoreStatus])
  );
  assert.deepEqual(scoreStatuses, {
    recovery: 'methodology_pending',
    activity: 'methodology_pending',
    sleep: 'methodology_pending',
    calm: 'methodology_pending',
    nutrition: 'methodology_pending',
    stress_recovery: 'methodology_pending',
    cycle: 'not_applicable',
    overall: 'methodology_pending',
    health_intelligence: 'methodology_pending'
  });
  assert.equal(scores.body.items.every((item: { calculationVersion: string }) => item.calculationVersion === 'HEALTH_INTELLIGENCE_V1'), true);
  assert.equal(scores.body.items[0].clientId, undefined);
  assert.equal(scores.body.items[0].inputSummary != null, true);

  const summary = await getJson(server.baseUrl, '/v1/intelligence/summary', {
    headers: authHeaders(session.token)
  });
  assert.equal(summary.response.status, 200);
  assert.equal(summary.body.status, 'insufficient_data');
  assert.equal(summary.body.energyBalanceScore, null);
  assert.equal(summary.body.stressResilienceScore, null);
  assert.equal(summary.body.physicalWellnessIndex, null);
  assert.equal(summary.body.activityScore, null);
  assert.equal(summary.body.sleepScore, null);
  assert.equal(summary.body.healthIntelligenceScore, null);
});

test('GET /v1/health/sync/status reports durable sync state without internal ownership ids', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  const empty = await getJson(server.baseUrl, '/v1/health/sync/status', {
    headers: authHeaders(session.token)
  });
  assert.equal(empty.response.status, 200);
  assert.equal(empty.body.overallStatus, 'NOT_CONNECTED');
  assert.equal(empty.body.recordsSynced, 0);

  const client = await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client);
  await ingestHealthObservations({ accountId:session.current.body.accountId, clientId:client.id }, [{
    metricType:'steps', value:7400, unit:'count', measuredAtISO:'2026-08-05T06:00:00.000Z',
    sourceProvider:'health_connect', sourceRecordId:'hc-status-steps-1', syncKey:'hc-status-steps-1'
  }]);

  const status = await getJson(server.baseUrl, '/v1/health/sync/status', {
    headers: authHeaders(session.token)
  });
  assert.equal(status.response.status, 200);
  assert.equal(status.body.overallStatus, 'CONNECTED');
  assert.equal(status.body.healthConnect.status, 'CONNECTED');
  assert.equal(status.body.healthConnect.connectionAuthority, 'OBSERVATION_INFERRED');
  assert.equal(status.body.healthConnect.consentStatus, 'UNKNOWN_LEGACY');
  assert.equal(status.body.healthConnect.currentOsPermissionVerified, false);
  assert.equal(status.body.recordsSynced, 1);
  assert.equal(status.body.clientId, undefined);
  assert.equal(status.body.userId, undefined);
});

test('foundation endpoints reject missing auth', async () => {
  const health = await getJson(server.baseUrl, '/v1/health/observations');
  assert.equal(health.response.status, 401);

  const biomarkers = await getJson(server.baseUrl, '/v1/biomarkers');
  assert.equal(biomarkers.response.status, 401);

  const scores = await getJson(server.baseUrl, '/v1/intelligence/scores');
  assert.equal(scores.response.status, 401);
});


test('stress intelligence exposes all approved PSS-10 questions and computes reverse-scored results', async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  const questions = await getJson(server.baseUrl, '/v1/intelligence/stress/questions', {
    headers: authHeaders(session.token)
  });
  assert.equal(questions.response.status, 200);
  assert.equal(questions.body.scale, 'PSS-10');
  assert.equal(questions.body.items.length, 10);

  const answers = questions.body.items.map((item: { id: string }, index: number) => ({
    questionId: item.id,
    score: index % 2 === 0 ? 3 : 1
  }));
  const assessment = await postJson(server.baseUrl, '/v1/intelligence/stress/assessments', { answers }, {
    headers: authHeaders(session.token)
  });
  assert.equal(assessment.response.status, 200);
  assert.equal(assessment.body.scale, 'PSS-10');
  assert.equal(typeof assessment.body.totalScore, 'number');
  assert.equal(typeof assessment.body.resilienceScore, 'number');
  assert.equal(['low', 'moderate', 'high'].includes(assessment.body.stressBand), true);
});
