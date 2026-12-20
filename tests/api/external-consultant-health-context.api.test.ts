import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { resetDelegatedAuthorityReplayStoreForTests } from '../../backend/src/modules/auth/delegated-authority.js';
import { pss10Items } from '../../backend/src/modules/assessments/assessment-definitions.js';
import { authHeaders, createAuthenticatedSession } from '../helpers/auth.js';
import { getJson, patchJson, postJson, putJson } from '../helpers/http.js';
import { resetTestState, startTestServer } from '../helpers/testServer.js';
import { getClientByAccountUserId } from '../../backend/src/modules/client/client.repository.js';
import { createHealthScore } from '../../backend/src/modules/intelligence/health-scores.repository.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

const sign = (userId: string, scopes: string[], permission = 'fiteatsy.external.health.read', purpose = 'external_consultant_health') => {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({
    alg: 'RS256', typ: 'Zestiva-Delegated-Authority', kid: 'external-health-test-key'
  })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iss: 'zestiva-platform', sub: 'external-consultant-test', aud: 'fiteatsy-backend',
    iat: now, exp: now + 180, jti: crypto.randomUUID(), product: 'fiteatsy',
    permissions: [permission], purpose,
    actor_type: 'EXTERNAL_CONSULTANT', tenant_id: 'practice-test', connection_id: 'connection-test',
    fiteatsy_user_id: userId, scopes
  })).toString('base64url');
  const input = `${header}.${payload}`;
  return `${input}.${crypto.sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
};

let server: Awaited<ReturnType<typeof startTestServer>>;

test.before(async () => {
  process.env.ZESTIVA_DELEGATION_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  process.env.ZESTIVA_DELEGATION_KEY_ID = 'external-health-test-key';
  server = await startTestServer();
});

test.after(async () => { await server?.close(); });
test.beforeEach(async () => {
  await resetTestState();
  resetDelegatedAuthorityReplayStoreForTests();
});

test('delegated health context returns the persisted canonical food preferences and completed Fiteatsy assessment', async () => {
  const client = await createAuthenticatedSession(server.baseUrl, {
    name: 'Delegated Health Client', email: `delegated-health-${Date.now()}@example.com`, setupPin: false
  });
  const pin = await putJson(server.baseUrl, '/v1/auth/create-pin', { newPin: '946281', confirmNewPin: '946281' }, { headers: authHeaders(client.token) });
  assert.equal(pin.response.status, 201, JSON.stringify(pin.body));
  const preferences = {
    dietType: 'non_vegetarian', proteins: ['Eggs', 'Chicken'], cuisines: ['Maharashtrian', 'North Indian'],
    foodsLiked: ['Poha'], foodsDisliked: ['Oats'], foodsAvoided: ['Mushroom'],
    likedFoodIds: ['food-poha'], dislikedFoodIds: ['food-oats'], avoidedFoodIds: ['food-mushroom'],
    restrictions: ['No onion after sunset'], staplePreference: 'both', dairyPreference: 'allowed',
    practicality: ['Office-friendly']
  };
  const saved = await putJson(server.baseUrl, '/v1/platform/food-preferences', preferences, { headers: authHeaders(client.token) });
  assert.equal(saved.response.status, 200, JSON.stringify(saved.body));

  const started = await postJson(server.baseUrl, '/v1/assessments/PSS10/sessions', {}, { headers: authHeaders(client.token) });
  assert.equal(started.response.status, 201, JSON.stringify(started.body));
  const sessionId = started.body.session.id;
  const responses = pss10Items.map((item) => ({ itemId: item.id, selectedValue: 1 }));
  const responsesSaved = await putJson(server.baseUrl, `/v1/assessments/sessions/${sessionId}/responses`, { responses }, { headers: authHeaders(client.token) });
  assert.equal(responsesSaved.response.status, 200, JSON.stringify(responsesSaved.body));
  const completed = await postJson(server.baseUrl, `/v1/assessments/sessions/${sessionId}/complete`, {}, { headers: authHeaders(client.token) });
  assert.equal(completed.response.status, 200, JSON.stringify(completed.body));

  const delegated = await getJson(server.baseUrl, `/v1/internal/external-consultant-access/${client.current.body.accountId}/health-context`, {
    headers: { 'x-zestiva-delegation': sign(client.current.body.accountId, ['PROFILE', 'HEALTH_SUMMARY']) }
  });
  assert.equal(delegated.response.status, 200, JSON.stringify(delegated.body));
  assert.deepEqual(delegated.body.foodPreferences.profile, preferences);
  assert.equal(delegated.body.assessment.type, 'PSS10');
  assert.equal(delegated.body.assessment.status, 'COMPLETED');
  assert.equal(delegated.body.assessment.result.sessionId, sessionId);
  assert.equal(delegated.body.measurements, null);
});

test('delegated health context omits preferences and assessment when their consent scopes are absent', async () => {
  const client = await createAuthenticatedSession(server.baseUrl, {
    name: 'Scoped Health Client', email: `scoped-health-${Date.now()}@example.com`
  });
  const delegated = await getJson(server.baseUrl, `/v1/internal/external-consultant-access/${client.current.body.accountId}/health-context`, {
    headers: { 'x-zestiva-delegation': sign(client.current.body.accountId, ['MEASUREMENTS']) }
  });
  assert.equal(delegated.response.status, 200, JSON.stringify(delegated.body));
  assert.equal(delegated.body.profile, null);
  assert.equal(delegated.body.foodPreferences, null);
  assert.equal(delegated.body.assessment, null);
  assert.notEqual(delegated.body.measurements, null);
});

test('delegated Care evidence is projected only from the connected member and filtered by existing consent scopes', async () => {
  const client = await createAuthenticatedSession(server.baseUrl, {
    name: 'Delegated Care Evidence Client', email: `delegated-care-${Date.now()}@example.com`
  });
  const owner = await getClientByAccountUserId(client.current.body.accountId);
  assert.ok(owner);
  const healthDay = new Date().toISOString().slice(0, 10);
  const score = await createHealthScore({ accountId: client.current.body.accountId, clientId: owner.id }, {
    scoreType: 'recovery', scoreValue: 74, scoreStatus: 'available', confidence: 0.8,
    inputSummary: { fixture: 'delegated-care-evidence' }, calculationVersion: 'CARE_TEST_V1', healthDay
  });
  const delegated = await getJson(server.baseUrl, `/v1/internal/external-consultant-access/${client.current.body.accountId}/care-evidence?period=7&healthDay=${healthDay}`, {
    headers: { 'x-zestiva-delegation': sign(client.current.body.accountId, ['HEALTH_SUMMARY']) }
  });
  assert.equal(delegated.response.status, 200, JSON.stringify(delegated.body));
  assert.equal(delegated.body.evidence.some((item: { id: string; scope: string }) => item.id === `score:${score.id}` && item.scope === 'HEALTH_SUMMARY'), true);
  assert.equal(delegated.body.evidence.some((item: { scope: string }) => item.scope === 'PROFILE'), false);
});

test('delegated energy estimate uses authoritative stored inputs, explicit activity assumption, and consent', async () => {
  const client = await createAuthenticatedSession(server.baseUrl, {
    name: 'Energy Estimate Client', email: `energy-estimate-${Date.now()}@example.com`
  });
  const profile = await patchJson(server.baseUrl, '/v1/platform/health-profile', {
    dateOfBirthISO: '1990-04-12T00:00:00.000Z', gender: 'Female', heightCm: 164,
    currentWeightKg: 62, activityLevel: 'Sedentary'
  }, { headers: authHeaders(client.token) });
  assert.equal(profile.response.status, 200, JSON.stringify(profile.body));
  const token = sign(client.current.body.accountId, ['PROFILE', 'MEASUREMENTS'], 'fiteatsy.external.health.calculate', 'external_consultant_health_calculation');
  const calculated = await postJson(server.baseUrl, `/v1/internal/external-consultant-access/${client.current.body.accountId}/health-calculations/energy-estimate`, {
    activityLevel: 'moderate', energyAdjustmentKcal: -250
  }, { headers: { 'x-zestiva-delegation': token } });
  assert.equal(calculated.response.status, 200, JSON.stringify(calculated.body));
  assert.equal(calculated.body.methodology, 'm2-health-calculations-v1');
  assert.equal(calculated.body.activityAssumption, 'moderate');
  assert.equal(calculated.body.energyAdjustmentKcal, -250);
  assert.equal(calculated.body.bmr.status, 'AVAILABLE');
  assert.equal(calculated.body.tdee.status, 'AVAILABLE');
  assert.equal(calculated.body.adjustedDailyEnergy, calculated.body.tdee.value - 250);
  assert.equal(calculated.body.inputs.heightCm, 164);
  assert.equal(calculated.body.inputs.weightKg, 62);
});

test('delegated energy estimate fails closed without both profile and measurements consent', async () => {
  const client = await createAuthenticatedSession(server.baseUrl, {
    name: 'Energy Consent Client', email: `energy-consent-${Date.now()}@example.com`
  });
  const token = sign(client.current.body.accountId, ['PROFILE'], 'fiteatsy.external.health.calculate', 'external_consultant_health_calculation');
  const denied = await postJson(server.baseUrl, `/v1/internal/external-consultant-access/${client.current.body.accountId}/health-calculations/energy-estimate`, {
    activityLevel: 'light', energyAdjustmentKcal: 0
  }, { headers: { 'x-zestiva-delegation': token } });
  assert.equal(denied.response.status, 403, JSON.stringify(denied.body));
  assert.equal(denied.body.error, 'HEALTH_CALCULATION_CONSENT_REQUIRED');
});
