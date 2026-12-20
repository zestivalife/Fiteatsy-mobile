import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { resetDelegatedAuthorityReplayStoreForTests } from '../../backend/src/modules/auth/delegated-authority.js';
import { getClientByAccountUserId } from '../../backend/src/modules/client/client.repository.js';
import { listNotificationsForClient } from '../../backend/src/modules/platform/platform.store.js';
import { createAuthenticatedSession } from '../helpers/auth.js';
import { postJson } from '../helpers/http.js';
import { resetTestState, startTestServer } from '../helpers/testServer.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

const sign = (userId: string) => {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({
    alg: 'RS256', typ: 'Zestiva-Delegated-Authority', kid: 'external-care-notification-test-key'
  })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iss: 'zestiva-platform', sub: 'external-consultant-test', aud: 'fiteatsy-backend',
    iat: now, exp: now + 180, jti: crypto.randomUUID(), product: 'fiteatsy',
    permissions: ['fiteatsy.external.care.notify'], purpose: 'external_consultant_care_notification',
    actor_type: 'EXTERNAL_CONSULTANT', tenant_id: 'practice-test', connection_id: 'connection-test',
    fiteatsy_user_id: userId, scopes: ['HEALTH_SUMMARY']
  })).toString('base64url');
  const input = `${header}.${payload}`;
  return `${input}.${crypto.sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
};

let server: Awaited<ReturnType<typeof startTestServer>>;

test.before(async () => {
  process.env.ZESTIVA_DELEGATION_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  process.env.ZESTIVA_DELEGATION_KEY_ID = 'external-care-notification-test-key';
  server = await startTestServer();
});

test.after(async () => { await server?.close(); });
test.beforeEach(async () => {
  await resetTestState();
  resetDelegatedAuthorityReplayStoreForTests();
});

test('delegated consultant Care notification is safe, target-scoped and idempotent', async () => {
  const client = await createAuthenticatedSession(server.baseUrl, {
    name: 'Care Notification Client', email: `care-notification-${Date.now()}@example.com`, setupPin: false
  });
  const userId = client.current.body.accountId;
  const path = `/v1/internal/external-consultant-access/${userId}/care-message-notifications`;
  const messageId = crypto.randomUUID();
  const headers = { 'x-zestiva-delegation': sign(userId) };

  const first = await postJson(server.baseUrl, path, { messageId }, { headers });
  assert.equal(first.response.status, 201, JSON.stringify(first.body));
  const second = await postJson(server.baseUrl, path, { messageId }, { headers: { 'x-zestiva-delegation': sign(userId) } });
  assert.equal(second.response.status, 201, JSON.stringify(second.body));
  assert.equal(first.body.notificationId, second.body.notificationId);

  const owner = await getClientByAccountUserId(userId);
  assert.ok(owner);
  const notifications = await listNotificationsForClient(owner.id);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0]?.title, 'New Care message');
  assert.equal(notifications[0]?.body, 'Open Care Messages to view a message from your professional.');
});
