import assert from 'node:assert/strict';
import test from 'node:test';
import { authHeaders, createAuthenticatedSession } from '../helpers/auth.js';
import { getJson } from '../helpers/http.js';
import { resetTestState, startTestServer } from '../helpers/testServer.js';
import { getClientByAccountUserId } from '../../backend/src/modules/client/client.repository.js';
import { createHealthScore } from '../../backend/src/modules/intelligence/health-scores.repository.js';
import { ingestHealthObservations } from '../../backend/src/modules/health/health-observations.repository.js';
import type { ClientOwnershipContext } from '../../backend/src/modules/platform/platform.types.js';

let server: Awaited<ReturnType<typeof startTestServer>>;

test.before(async () => { server = await startTestServer(); });
test.after(async () => { await server?.close(); });
test.beforeEach(async () => { await resetTestState(); });

const today = () => new Date().toISOString().slice(0, 10);
const shiftDay = (day: string, offset: number) => {
  const date = new Date(`${day}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};
const ownerFor = async (tokenSession: Awaited<ReturnType<typeof createAuthenticatedSession>>): Promise<ClientOwnershipContext> => {
  const client = await getClientByAccountUserId(tokenSession.current.body.accountId);
  assert.ok(client);
  return { accountId: tokenSession.current.body.accountId, clientId: client.id };
};

test('Care projects only the authenticated member’s persisted health evidence without recalculating scores', async () => {
  const member = await createAuthenticatedSession(server.baseUrl);
  const otherMember = await createAuthenticatedSession(server.baseUrl);
  const owner = await ownerFor(member);
  const otherOwner = await ownerFor(otherMember);
  const healthDay = today();

  const recovery = await createHealthScore(owner, {
    scoreType: 'recovery', scoreValue: 73, scoreStatus: 'available', confidence: 0.8,
    inputSummary: { fixture: 'care-overview' }, calculationVersion: 'CARE_TEST_V1', healthDay
  });
  await createHealthScore(otherOwner, {
    scoreType: 'recovery', scoreValue: 19, scoreStatus: 'available', confidence: 0.8,
    inputSummary: { fixture: 'other-member' }, calculationVersion: 'CARE_TEST_V1', healthDay
  });
  await ingestHealthObservations(owner, [{
    metricType: 'steps', value: 7_200, unit: 'count', measuredAtISO: `${healthDay}T10:00:00.000Z`,
    sourceProvider: 'care_test', sourceRecordId: 'care-test-steps', syncKey: 'care-test-steps'
  }]);

  const response = await getJson(server.baseUrl, `/v1/care/overview?period=7&healthDay=${healthDay}`, { headers: authHeaders(member.token) });
  assert.equal(response.response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.item.range.periodDays, 7);
  assert.equal(response.body.item.scores.find((item: { scoreType: string } | null) => item?.scoreType === 'recovery')?.scoreValue, 73);
  assert.equal(response.body.item.evidence.some((item: { id: string }) => item.id === `score:${recovery.id}`), true);
  assert.equal(response.body.item.evidence.some((item: { summary: string }) => item.summary.includes('19')), false);
  assert.equal(response.body.item.consistency.availableMetricTypes.includes('steps'), true);
});

test('Care rejects unsupported comparison ranges and does not expose another account’s evidence reference', async () => {
  const member = await createAuthenticatedSession(server.baseUrl);
  const otherMember = await createAuthenticatedSession(server.baseUrl);
  const otherOwner = await ownerFor(otherMember);
  const score = await createHealthScore(otherOwner, {
    scoreType: 'activity', scoreValue: 66, scoreStatus: 'available', confidence: 0.8,
    inputSummary: { fixture: 'other-member' }, calculationVersion: 'CARE_TEST_V1', healthDay: today()
  });

  const invalidRange = await getJson(server.baseUrl, '/v1/care/overview?period=14', { headers: authHeaders(member.token) });
  assert.equal(invalidRange.response.status, 400);
  const privateEvidence = await getJson(server.baseUrl, `/v1/care/evidence/score:${score.id}`, { headers: authHeaders(member.token) });
  assert.equal(privateEvidence.response.status, 404);
});

test('Care projects canonical recorded-day comparison evidence without substituting unavailable families', async () => {
  const member = await createAuthenticatedSession(server.baseUrl);
  const owner = await ownerFor(member);
  const healthDay = today();
  const priorDay = shiftDay(healthDay, -7);

  await ingestHealthObservations(owner, [
    {
      metricType: 'steps', value: 7_200, unit: 'count', measuredAtISO: `${healthDay}T00:00:00.000Z`,
      sourceProvider: 'care_test', sourceRecordId: 'current-steps', syncKey: 'current-steps'
    },
    {
      metricType: 'steps', value: 6_800, unit: 'count', measuredAtISO: `${priorDay}T12:00:00.000Z`,
      sourceProvider: 'care_test', sourceRecordId: 'previous-steps', syncKey: 'previous-steps'
    }
  ]);
  await createHealthScore(owner, {
    scoreType: 'recovery', scoreValue: 72, scoreStatus: 'available', confidence: 0.8,
    inputSummary: { fixture: 'care-current-recovery' }, calculationVersion: 'CARE_TEST_V1', healthDay
  });
  await createHealthScore(owner, {
    scoreType: 'recovery', scoreValue: 65, scoreStatus: 'available', confidence: 0.8,
    inputSummary: { fixture: 'care-previous-recovery' }, calculationVersion: 'CARE_TEST_V1', healthDay: priorDay
  });

  const response = await getJson(server.baseUrl, `/v1/care/overview?period=7&healthDay=${healthDay}`, { headers: authHeaders(member.token) });
  assert.equal(response.response.status, 200, JSON.stringify(response.body));
  const calculations = response.body.item.calculations as Array<{ id: string; state: string; current: { value: number } | null; previous: { value: number } | null; methodologyVersion: string }>;
  const activity = calculations.find((item) => item.id === 'CARE-006');
  const recovery = calculations.find((item) => item.id === 'CARE-009');
  const energyBalance = calculations.find((item) => item.id === 'CARE-016');
  assert.deepEqual(activity?.current, { value: 7200, unit: 'steps/day' });
  assert.deepEqual(activity?.previous, { value: 6800, unit: 'steps/day' });
  assert.deepEqual(recovery?.current, { value: 72, unit: '/100' });
  assert.deepEqual(recovery?.previous, { value: 65, unit: '/100' });
  assert.equal(recovery?.methodologyVersion, 'CARE_LONGITUDINAL_V1');
  assert.equal(energyBalance?.state, 'NOT_AVAILABLE');
  assert.equal(energyBalance?.current, null);
});
