import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { platformConsultantReferralSchema } from '../../backend/src/modules/professional-assignments/professional-assignment.contract.js';

const repository = readFileSync(new URL('../../backend/src/modules/professional-assignments/professional-assignments.repository.ts', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../../backend/src/modules/admin/delegated.routes.ts', import.meta.url), 'utf8');

test('platform Consultant referral accepts exact canonical Auth identity only', () => {
  const parsed = platformConsultantReferralSchema.safeParse({
    clientUserId: '11111111-1111-4111-8111-111111111111',
    authIdentityId: '22222222-2222-4222-8222-222222222222',
    displayName: 'Avengers Doom',
    email: 'avengers@example.test',
    professionalType: 'DIETITIAN_NUTRITIONIST',
  });
  assert.equal(parsed.success, true);
  assert.equal(platformConsultantReferralSchema.safeParse({ ...parsed.data, authIdentityId: 'ext_invalid' }).success, false);
});

test('platform Consultant assignment preserves tenant and consent boundaries', () => {
  assert.match(repository, /PLATFORM_CONSULTANT_REFERRAL/);
  assert.match(repository, /ZESTIVA_TENANT_ID/);
  assert.match(repository, /ensureCanonicalZestivaMembership/);
  assert.match(repository, /external_consultant_signups[\s\S]*auth_identity_id=\$1 or fiteatsy_user_id=\$1/);
  assert.match(repository, /allowedRoles = new Set\(\['consultant', 'practitioner', 'dietician', 'senior_consultant'\]\)/);
  assert.match(repository, /tenant_id<>\$2/);
  assert.doesNotMatch(repository, /createPlatformConsultantReferral[\s\S]*external_fiteatsy_consents/);
  assert.doesNotMatch(repository, /createPlatformConsultantReferral[\s\S]*external_fiteatsy_connections/);
  assert.match(routes, /connectionState: 'PENDING_CLIENT_CONNECTION'/);
  assert.match(routes, /consentState: 'NOT_GRANTED'/);
});
