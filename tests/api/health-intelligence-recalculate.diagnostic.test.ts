import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { authHeaders, createAuthenticatedSession } from '../helpers/auth.js';
import { postJson } from '../helpers/http.js';
import { resetTestState, startTestServer } from '../helpers/testServer.js';
import { getPool, pool } from '../../backend/src/db/pool.js';
import { getClientByAccountUserId } from '../../backend/src/modules/client/client.repository.js';
import {
  ingestHealthObservations,
  type HealthObservationInput
} from '../../backend/src/modules/health/health-observations.repository.js';
import type { ClientOwnershipContext } from '../../backend/src/modules/platform/platform.types.js';

let server: Awaited<ReturnType<typeof startTestServer>>;
let fixtureSequence = 0;

test.before(async () => {
  server = await startTestServer();
});

test.after(async () => {
  await server.close();
});

test.beforeEach(async () => {
  await resetTestState();
});

const shiftDay = (day: string, offset: number) => {
  const value = new Date(`${day}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};

const currentHealthDay = (referenceTime = new Date()) => referenceTime.toISOString().slice(0, 10);

const nextFixturePrefix = () => `def005-diagnostic-${++fixtureSequence}`;

const createOwner = async () => {
  const session = await createAuthenticatedSession(server.baseUrl);
  const client = await getClientByAccountUserId(session.current.body.accountId);
  assert.ok(client, 'authenticated synthetic session must own a Fiteatsy client');
  return {
    session,
    owner: {
      accountId: session.current.body.accountId,
      clientId: client.id
    } satisfies ClientOwnershipContext
  };
};

const representativeObservations = (
  healthDay: string,
  prefix: string,
  days: number,
  referenceTime?: Date
): { observations: HealthObservationInput[]; stepsForHealthDay: number } => {
  const observations: HealthObservationInput[] = [];
  let stepsForHealthDay = 0;
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = shiftDay(healthDay, -offset);
    const steps = 6_000 + (days - offset) * 100;
    if (offset === 0) stepsForHealthDay = steps;
    const time = offset === 0 && referenceTime ? referenceTime.toISOString() : `${day}T12:00:00.000Z`;
    const dayPrefix = `${prefix}-${day}`;
    observations.push(
      { metricType: 'steps', value: steps, unit: 'count', measuredAtISO: time, sourceProvider: 'def005_diagnostic', sourceRecordId: `${dayPrefix}-steps`, syncKey: `${dayPrefix}-steps` },
      { metricType: 'active_energy_kcal', value: 450, unit: 'kcal', measuredAtISO: time, sourceProvider: 'def005_diagnostic', sourceRecordId: `${dayPrefix}-energy`, syncKey: `${dayPrefix}-energy` },
      { metricType: 'sleep_minutes', value: 430, unit: 'min', measuredAtISO: time, sourceProvider: 'def005_diagnostic', sourceRecordId: `${dayPrefix}-sleep`, syncKey: `${dayPrefix}-sleep` },
      { metricType: 'resting_heart_rate', value: 62, unit: 'bpm', measuredAtISO: time, sourceProvider: 'def005_diagnostic', sourceRecordId: `${dayPrefix}-rhr`, syncKey: `${dayPrefix}-rhr` },
      { metricType: 'hrv_sdnn_ms', value: 48, unit: 'ms', measuredAtISO: time, sourceProvider: 'def005_diagnostic', sourceRecordId: `${dayPrefix}-hrv`, syncKey: `${dayPrefix}-hrv` }
    );
  }
  return { observations, stepsForHealthDay };
};

const seedRepresentativeObservations = async (owner: ClientOwnershipContext, healthDay: string, days = 7, referenceTime?: Date) => {
  const fixture = representativeObservations(healthDay, nextFixturePrefix(), days, referenceTime);
  const result = await ingestHealthObservations(owner, fixture.observations);
  assert.equal(result.accepted.length, fixture.observations.length);
  assert.deepEqual(result.rejected, []);
  return fixture;
};

const recalculate = async (token: string, body: Record<string, unknown>) => {
  const startedAt = performance.now();
  const response = await postJson(server.baseUrl, '/v1/health/intelligence:recalculate', body, {
    headers: authHeaders(token)
  });
  return { ...response, durationMs: performance.now() - startedAt };
};

const diagnostic = (t: test.TestContext, scenario: string, detail: Record<string, unknown>) => {
  t.diagnostic(JSON.stringify({ diagnostic: 'DEF-005', scenario, ...detail }));
};

test('DEF-005 A: recalculation succeeds for an authenticated client with representative observations and no aggregate assertions', async (t) => {
  const { session, owner } = await createOwner();
  const healthDay = currentHealthDay();
  const fixture = await seedRepresentativeObservations(owner, healthDay);

  const result = await recalculate(session.token, { healthDay, timezone: 'UTC' });

  diagnostic(t, 'A', {
    httpStatus: result.response.status,
    totalDurationMs: result.durationMs,
    seededObservationCount: fixture.observations.length,
    stageDurations: 'UNAVAILABLE_WITHOUT_APPLICATION_INSTRUMENTATION',
    postgresErrorCode: null
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.recalculated, true);
});

test('DEF-005 B: recalculation persists a valid aggregate assertion after canonical computation', async (t) => {
  const { session, owner } = await createOwner();
  const referenceTime = new Date(Date.now() - 60_000);
  const healthDay = currentHealthDay(referenceTime);
  const fixture = await seedRepresentativeObservations(owner, healthDay, 7, referenceTime);

  const result = await recalculate(session.token, {
    healthDay,
    timezone: 'UTC',
    aggregateAssertions: [{
      healthDay,
      metricType: 'steps',
      value: fixture.stepsForHealthDay,
      unit: 'count',
      aggregateVersion: 'HEALTH_AGGREGATION_V2',
      lineageHash: 'def005-valid-aggregate-assertion',
      aggregateSource: 'CANONICAL_RAW_RECOMPUTATION',
      rawLineageAvailable: true,
      calculatedAtISO: referenceTime.toISOString()
    }]
  });

  diagnostic(t, 'B', {
    httpStatus: result.response.status,
    totalDurationMs: result.durationMs,
    parity: result.body.parity,
    stageDurations: 'UNAVAILABLE_WITHOUT_APPLICATION_INSTRUMENTATION',
    postgresErrorCode: null
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.parity.length, 1);
  assert.equal(result.body.parity[0].status, 'MATCH');
  assert.equal(result.body.parity[0].backendValue, 6_700);
});

test('DEF-005 C: repeated recalculation of the same client and health day remains observable through the actual route', async (t) => {
  const { session, owner } = await createOwner();
  const healthDay = currentHealthDay();
  await seedRepresentativeObservations(owner, healthDay);

  const first = await recalculate(session.token, { healthDay, timezone: 'UTC' });
  const second = await recalculate(session.token, { healthDay, timezone: 'UTC' });
  const scoreRows = await pool.query(
    `select count(*)::int as count
       from health_scores
      where user_id=$1 and client_id=$2 and health_day=$3::date`,
    [owner.accountId, owner.clientId, healthDay]
  );

  diagnostic(t, 'C', {
    firstHttpStatus: first.response.status,
    secondHttpStatus: second.response.status,
    firstDurationMs: first.durationMs,
    secondDurationMs: second.durationMs,
    persistedScoreRowsForHealthDay: scoreRows.rows[0]?.count ?? null,
    stageDurations: 'UNAVAILABLE_WITHOUT_APPLICATION_INSTRUMENTATION',
    postgresErrorCode: null
  });
  assert.equal(first.response.status, 200, JSON.stringify(first.body));
  assert.equal(second.response.status, 200, JSON.stringify(second.body));
});

test('DEF-005 D: recalculation accepts a deterministic larger observation history through the real pipeline', async (t) => {
  const { session, owner } = await createOwner();
  const healthDay = currentHealthDay();
  const fixture = await seedRepresentativeObservations(owner, healthDay, 90);

  const result = await recalculate(session.token, { healthDay, timezone: 'UTC' });

  diagnostic(t, 'D', {
    httpStatus: result.response.status,
    totalDurationMs: result.durationMs,
    seededObservationCount: fixture.observations.length,
    historyDays: 90,
    stageDurations: 'UNAVAILABLE_WITHOUT_APPLICATION_INSTRUMENTATION',
    postgresErrorCode: null
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.body));
});

class Def005CalculationFailure extends Error {
  override name = 'Def005CalculationFailure';
}

class Def005QueueEnqueueFailure extends Error {
  override name = 'Def005QueueEnqueueFailure';
}

const controlledRecalculationFailure = async (t: test.TestContext, queueFails: boolean) => {
  const { session } = await createOwner();
  const healthDay = currentHealthDay();
  const database = getPool();
  const originalQuery = database.query.bind(database) as (...args: unknown[]) => Promise<unknown>;
  const healthErrors: Array<{ errorCode?: unknown }> = [];
  const queueErrors: Array<{ errorCode?: unknown }> = [];
  let queueAttempts = 0;

  t.mock.method(console, 'error', ((event: unknown, detail: unknown) => {
    if (event === 'HEALTH_API_FAILURE' && detail && typeof detail === 'object') {
      healthErrors.push(detail as { errorCode?: unknown });
    }
    if (event === 'HEALTH_RECALCULATION_ENQUEUE_FAILURE' && detail && typeof detail === 'object') {
      queueErrors.push(detail as { errorCode?: unknown });
    }
  }) as unknown as typeof console.error);
  t.mock.method(database, 'query', (async (...args: unknown[]) => {
    const statement = typeof args[0] === 'string'
      ? args[0]
      : args[0] && typeof args[0] === 'object' && 'text' in args[0]
        ? String((args[0] as { text?: unknown }).text ?? '')
        : '';
    if (/from\s+health_observations/i.test(statement)) throw new Def005CalculationFailure('DEF005_CALCULATION_SENTINEL');
    if (/insert\s+into\s+health_intelligence_recalculation_queue/i.test(statement)) {
      queueAttempts += 1;
      if (!queueFails) return originalQuery(...args);
      throw new Def005QueueEnqueueFailure('DEF005_QUEUE_ENQUEUE_SENTINEL');
    }
    return originalQuery(...args);
  }) as unknown as typeof database.query);

  const result = await recalculate(session.token, { healthDay, timezone: 'UTC' });

  return { healthDay, healthErrors, queueAttempts, queueErrors, result };
};

test('DEF-005 E1: a calculation failure reaches the existing error middleware when queue enqueue succeeds', async (t) => {
  const { healthDay, healthErrors, queueAttempts, queueErrors, result } = await controlledRecalculationFailure(t, false);

  diagnostic(t, 'E1', {
    httpStatus: result.response.status,
    totalDurationMs: result.durationMs,
    originalCalculationFailure: 'Def005CalculationFailure',
    observedRouteErrorCode: healthErrors.at(-1)?.errorCode ?? null,
    queueAttempts,
    queueFailureErrorCode: queueErrors.at(-1)?.errorCode ?? null,
    postgresErrorCode: 'UNAVAILABLE_CONTROLLED_NON_POSTGRES_FAILURE',
    stageDurations: 'UNAVAILABLE_WITHOUT_APPLICATION_INSTRUMENTATION'
  });
  assert.equal(result.response.status, 500, JSON.stringify(result.body));
  assert.equal(result.body.error, 'HEALTH_OPERATION_FAILED');
  assert.equal(healthErrors.at(-1)?.errorCode, 'Def005CalculationFailure');
  assert.equal(queueAttempts, 1);
  assert.equal(queueErrors.length, 0);
  assert.ok(result.durationMs < 15_000, `route must complete before the test request timeout; received ${result.durationMs}ms for ${healthDay}`);
});

test('DEF-005 E2: a queue-enqueue failure does not replace the original calculation failure', async (t) => {
  const { healthDay, healthErrors, queueAttempts, queueErrors, result } = await controlledRecalculationFailure(t, true);

  diagnostic(t, 'E2', {
    httpStatus: result.response.status,
    totalDurationMs: result.durationMs,
    originalCalculationFailure: 'Def005CalculationFailure',
    queueEnqueueFailure: 'Def005QueueEnqueueFailure',
    observedRouteErrorCode: healthErrors.at(-1)?.errorCode ?? null,
    queueAttempts,
    queueFailureErrorCode: queueErrors.at(-1)?.errorCode ?? null,
    postgresErrorCode: 'UNAVAILABLE_CONTROLLED_NON_POSTGRES_FAILURE',
    stageDurations: 'UNAVAILABLE_WITHOUT_APPLICATION_INSTRUMENTATION'
  });
  assert.equal(result.response.status, 500, JSON.stringify(result.body));
  assert.equal(result.body.error, 'HEALTH_OPERATION_FAILED');
  assert.equal(healthErrors.at(-1)?.errorCode, 'Def005CalculationFailure');
  assert.equal(queueAttempts, 1);
  assert.equal(queueErrors.at(-1)?.errorCode, 'Def005QueueEnqueueFailure');
  assert.ok(result.durationMs < 15_000, `route must complete before the test request timeout; received ${result.durationMs}ms for ${healthDay}`);
});
