import crypto from 'node:crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { requireDelegatedAuthority } from '../auth/delegated-authority.middleware.js';
import { executeDelegatedIdempotently } from './delegated-operation-idempotency.js';
import { issueQaAdminSessionHandoff } from '../auth/qa-session-handoff.js';
import { createQaAssignment, deactivateQaIdentity, provisionQaIdentity, recordQaIdentityReuse, resetQaOnboarding, revokeQaAssignment } from './qa-provisioning.repository.js';
import { bulkSetFoodAuthorisation, listFoodAuthorisation } from './common-food-admin.service.js';
import type { AuthenticatedAccount } from '../auth/auth.repository.js';
import { provisionExternalConsultant } from '../external-signup/external-signup.repository.js';
import { deactivateExternalQaPractice, EXTERNAL_QA_PROFESSIONS, provisionExternalQaPractice } from './external-qa-practice.repository.js';
import { listFiteatsyIntakeLeads } from './admin.repository.js';
import { issueTemporaryLoginPin } from '../auth/auth.service.js';
import { ensureRegisteredClientsForEligibleUsers } from '../consultants/consultants.repository.js';
import { createExternalPracticeReferral, createPlatformConsultantReferral, createProfessionalAssignment, createProfessionalAssignmentsBatch, discoverExternalPracticeProfessionals, discoverProfessionalsForAssignment, listClientAllocationPool, listProfessionalAssignments, ReassignmentRequiredError, revokeProfessionalAssignment, type ProfessionalType } from '../professional-assignments/professional-assignments.repository.js';
import { assignmentValidationDetails, externalPracticeReferralSchema, platformConsultantReferralSchema, professionalAssignmentBatchSchema, professionalAssignmentSchema } from '../professional-assignments/professional-assignment.contract.js';

export const delegatedRouter = Router();

const identitySchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(180),
  mobileNumber: z.string().trim().regex(/^\+?[0-9]{10,15}$/),
  reason: z.string().trim().min(3).max(240),
});
const qaAdminIdentitySchema = identitySchema.strict();
const assignmentSchema = z.object({ consultantUserId: z.string().trim().min(1), clientUserId: z.string().trim().min(1), reason: z.string().trim().min(3).max(240) });
const reasonSchema = z.object({ reason: z.string().trim().min(3).max(240) });
const foodAuthorisationQuerySchema = z.object({
  search: z.string().trim().optional(),
  category: z.string().optional(),
  status: z.enum(['PENDING', 'AUTHORISED', 'NOT_AUTHORISED']).optional(),
  nutritionCompleteness: z.enum(['COMPLETE', 'INCOMPLETE']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});
const foodAuthorisationBulkSchema = z.object({
  foodIds: z.array(z.string().min(1)).min(1).max(1000),
  status: z.enum(['AUTHORISED', 'NOT_AUTHORISED']),
  reason: z.string().trim().max(240).optional()
});
const externalConsultantProvisionSchema = z.object({
  authIdentityId: z.string().trim().min(1).max(180),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180).optional(),
  mobileNumber: z.string().trim().regex(/^\+?[0-9]{10,15}$/).optional(),
  accountType: z.enum(['INDEPENDENT_CONSULTANT', 'PRACTICE_OWNER']),
  professionalTitle: z.string().trim().max(120).optional(),
  speciality: z.string().trim().max(120).optional(),
  practiceName: z.string().trim().max(160).optional(),
  contactVerification: z.enum(['VERIFIED_MOBILE', 'UNVERIFIED_SIGNUP']).default('VERIFIED_MOBILE'),
  professionalDetails: z.record(z.string(), z.unknown()).optional(),
  country: z.string().trim().length(2).default('IN'),
  timezone: z.string().trim().min(3).max(80).default('Asia/Kolkata')
}).refine((value) => Boolean(value.email || value.mobileNumber), {
  message: 'An email address or mobile number is required.'
});
const externalQaPracticeSchema = z.object({
  fixtureKey: z.string().trim().min(12).max(96),
  authIdentityId: z.string().trim().min(1).max(180),
  professionCode: z.enum(EXTERNAL_QA_PROFESSIONS),
  tenantName: z.string().trim().min(3).max(160),
  consultantDisplayName: z.string().trim().min(2).max(120),
  consultantEmail: z.string().trim().email().max(180),
  clientCount: z.number().int().min(1).max(5).default(1),
  specialisation: z.string().trim().max(120).optional(),
  seedProfile: z.record(z.string(), z.unknown()).optional()
}).strict();

const actorId = (req: Request) => {
  const value = (req as Request & { delegatedAuthority?: { sub?: string } }).delegatedAuthority?.sub;
  if (!value) throw Object.assign(new Error('Delegated actor is missing.'), { status: 401, code: 'INVALID_ACTOR' });
  return value;
};

const respondError = (res: Response, error: unknown, fallback: string) => {
  const typed = error as Error & { status?: number; code?: string };
  return res.status(typed.status ?? 500).json({ error: typed.code ?? fallback, message: typed.status ? typed.message : 'Fiteatsy operation could not be completed.' });
};
const correlationReason = (req: Request, reason: string) => `${reason} [correlation:${req.header('x-correlation-id') || 'unavailable'}]`;
const delegatedAdminAccount = (req: Request) => ({
  accountId: actorId(req),
  user: { role: 'platform_owner' }
} as AuthenticatedAccount);

delegatedRouter.post(
  '/external-consultant-signups/provision',
  requireDelegatedAuthority('fiteatsy.external.signup.provision', 'external_consultant_signup', 'consultant_auth_service'),
  async (req, res) => {
    const idempotencyKey = req.header('idempotency-key')?.trim();
    if (!idempotencyKey) return res.status(400).json({ error: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A non-empty idempotency key is required.' });
    const parsed = externalConsultantProvisionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
    try {
      const value = await provisionExternalConsultant({
        ...parsed.data,
        idempotencyKey,
        actorReference: actorId(req)
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.status(value.state === 'ONBOARDING_IN_PROGRESS' ? 201 : 200).json(value);
    } catch (error) {
      return respondError(res, error, 'EXTERNAL_CONSULTANT_PROVISIONING_FAILED');
    }
  }
);

delegatedRouter.post('/qa-external-practices', requireDelegatedAuthority('fiteatsy.qa.external_practice.create', 'qa_external_practice', 'platform_owner'), async (req, res) => {
  const idempotencyKey = req.header('idempotency-key')?.trim();
  if (!idempotencyKey) return res.status(400).json({ error: 'IDEMPOTENCY_KEY_REQUIRED' });
  const parsed = externalQaPracticeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const value = await provisionExternalQaPractice({ ...parsed.data, actorReference: actorId(req), idempotencyKey });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(value.idempotentReplay ? 200 : 201).json(value);
  } catch (error) { return respondError(res, error, 'QA_EXTERNAL_PRACTICE_PROVISIONING_FAILED'); }
});

delegatedRouter.post('/qa-external-practices/:fixtureKey/deactivate', requireDelegatedAuthority('fiteatsy.qa.external_practice.deactivate', 'qa_external_practice', 'platform_owner'), async (req, res) => {
  const parsed = reasonSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try { return res.json(await deactivateExternalQaPractice(String(req.params.fixtureKey), actorId(req), parsed.data.reason)); }
  catch (error) { return respondError(res, error, 'QA_EXTERNAL_PRACTICE_DEACTIVATION_FAILED'); }
});

delegatedRouter.get('/food-authorisation', requireDelegatedAuthority('fiteatsy.food.authorisation.manage', 'food_authorisation', 'platform_owner'), async (req, res) => {
  const parsed = foodAuthorisationQuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
  try {
    return res.json(await listFoodAuthorisation(delegatedAdminAccount(req), parsed.data));
  } catch (error) { return respondError(res, error, 'FOOD_AUTHORISATION_LIST_FAILED'); }
});

delegatedRouter.post('/food-authorisation/bulk', requireDelegatedAuthority('fiteatsy.food.authorisation.manage', 'food_authorisation', 'platform_owner'), async (req, res) => {
  const parsed = foodAuthorisationBulkSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
  try {
    return res.json(await bulkSetFoodAuthorisation(delegatedAdminAccount(req), parsed.data));
  } catch (error) { return respondError(res, error, 'FOOD_AUTHORISATION_UPDATE_FAILED'); }
});

delegatedRouter.get('/intake-leads', requireDelegatedAuthority('fiteatsy.leads.read', 'lead_management', 'platform_owner'), async (_req, res) => {
  try {
    return res.status(200).json({ leads: await listFiteatsyIntakeLeads() });
  } catch (error) { return respondError(res, error, 'FITEATSY_LEADS_FAILED'); }
});

delegatedRouter.post('/users/:userId/temporary-login-pin', requireDelegatedAuthority('fiteatsy.login_pin.issue', 'login_pin_recovery', 'platform_owner'), async (req, res) => {
  const parsed = reasonSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const result = await executeDelegatedIdempotently({
      operation: 'temporary_login_pin_issue',
      key: req.header('idempotency-key') || '',
      execute: () => issueTemporaryLoginPin(actorId(req), String(req.params.userId), {
        userAgent: req.header('user-agent') ?? null,
        ipAddress: req.ip || null,
      }),
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return res.status(result.replayed ? 200 : 201).json({ ...result.value, displayOnce: true, idempotentReplay: result.replayed });
  } catch (error) { return respondError(res, error, 'PIN_ISSUE_FAILED'); }
});

delegatedRouter.post('/qa-clients', requireDelegatedAuthority('fiteatsy.qa.identity.create', 'qa_provisioning'), async (req, res) => {
  const parsed = identitySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const delegatedActorId = actorId(req);
    const result = await executeDelegatedIdempotently({ operation: 'qa_client_provision', key: req.header('idempotency-key') || '', execute: () => provisionQaIdentity({ ...parsed.data, reason: correlationReason(req, parsed.data.reason), role: 'user', actorUserId: null, actorReference: delegatedActorId }) });
    const reused = result.replayed || result.value.identityReused;
    return res.status(reused ? 200 : 201).json({ ...result.value, idempotentReplay: reused });
  } catch (error) { return respondError(res, error, 'QA_CLIENT_PROVISIONING_FAILED'); }
});

delegatedRouter.post('/qa-consultants', requireDelegatedAuthority('fiteatsy.qa.identity.create', 'qa_provisioning'), async (req, res) => {
  const parsed = identitySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const delegatedActorId = actorId(req);
    const result = await executeDelegatedIdempotently({ operation: 'qa_consultant_provision', key: req.header('idempotency-key') || '', execute: () => provisionQaIdentity({ ...parsed.data, reason: correlationReason(req, parsed.data.reason), role: 'consultant', actorUserId: null, actorReference: delegatedActorId }) });
    const reused = result.replayed || result.value.identityReused;
    return res.status(reused ? 200 : 201).json({ ...result.value, idempotentReplay: reused });
  } catch (error) { return respondError(res, error, 'QA_CONSULTANT_PROVISIONING_FAILED'); }
});

delegatedRouter.post('/qa-senior-consultants', requireDelegatedAuthority('fiteatsy.qa.identity.create', 'qa_provisioning'), async (req, res) => {
  const parsed = identitySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const delegatedActorId = actorId(req);
    const result = await executeDelegatedIdempotently({ operation: 'qa_senior_consultant_provision', key: req.header('idempotency-key') || '', execute: () => provisionQaIdentity({ ...parsed.data, reason: correlationReason(req, parsed.data.reason), role: 'senior_consultant', actorUserId: null, actorReference: delegatedActorId }) });
    const reused = result.replayed || result.value.identityReused;
    return res.status(reused ? 200 : 201).json({ ...result.value, idempotentReplay: reused });
  } catch (error) { return respondError(res, error, 'QA_SENIOR_CONSULTANT_PROVISIONING_FAILED'); }
});

delegatedRouter.post('/qa-admins', requireDelegatedAuthority('fiteatsy.qa.admin.create', 'qa_provisioning', 'platform_owner'), async (req, res) => {
  const idempotencyKey = req.header('idempotency-key')?.trim();
  if (!idempotencyKey) return res.status(400).json({ error: 'IDEMPOTENCY_KEY_REQUIRED', message: 'A non-empty idempotency key is required.' });
  const parsed = qaAdminIdentitySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const reason = correlationReason(req, parsed.data.reason);
    const delegatedActorId = actorId(req);
    const result = await executeDelegatedIdempotently({
      operation: 'qa_admin_provision',
      key: idempotencyKey,
      execute: () => provisionQaIdentity({ ...parsed.data, reason, role: 'admin', actorUserId: null, actorReference: delegatedActorId })
    });
    if (result.replayed) {
      await recordQaIdentityReuse({ actorUserId: null, actorReference: delegatedActorId, targetUserId: result.value.user.id, role: 'admin', reason });
    }
    const reused = result.replayed || result.value.identityReused;
    const exchange = await issueQaAdminSessionHandoff({
      actorReference: delegatedActorId,
      targetUserId: result.value.user.id,
      reason
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return res.status(reused ? 200 : 201).json({
      ...result.value,
      idempotentReplay: reused,
      handoff: 'one_time_exchange',
      exchange
    });
  } catch (error) { return respondError(res, error, 'QA_ADMIN_PROVISIONING_FAILED'); }
});

delegatedRouter.post('/client-assignments', requireDelegatedAuthority('fiteatsy.client.assign', 'client_assignment'), async (req, res) => {
  const parsed = assignmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const result = await executeDelegatedIdempotently({ operation: 'client_assignment', key: req.header('idempotency-key') || '', execute: async () => {
      const assignment = await createQaAssignment({ ...parsed.data, reason: correlationReason(req, parsed.data.reason), actorUserId: actorId(req) });
      if (!assignment) throw Object.assign(new Error('Both identities must be active QA accounts with compatible roles.'), { status: 400, code: 'INVALID_QA_ASSIGNMENT' });
      return { assignment };
    } });
    return res.status(result.replayed ? 200 : 201).json({ ...result.value, idempotentReplay: result.replayed });
  } catch (error) { return respondError(res, error, 'QA_ASSIGNMENT_FAILED'); }
});

delegatedRouter.delete('/client-assignments/:assignmentId', requireDelegatedAuthority('fiteatsy.client.assignment.revoke', 'client_assignment'), async (req, res) => {
  try {
    const result = await revokeQaAssignment({ actorUserId: actorId(req), assignmentId: String(req.params.assignmentId), reason: correlationReason(req, String(req.body?.reason || 'Delegated assignment revocation')) });
    if (!result) return res.status(404).json({ error: 'ASSIGNMENT_NOT_FOUND', message: 'Assignment was not found or is already revoked.' });
    return res.status(200).json({ assignment: result });
  } catch (error) { return respondError(res, error, 'QA_ASSIGNMENT_REVOKE_FAILED'); }
});

delegatedRouter.get('/professional-assignments/clients/pool', requireDelegatedAuthority('fiteatsy.client.assignment.read', 'client_assignment', 'platform_owner'), async (req, res) => {
  try {
    await ensureRegisteredClientsForEligibleUsers();
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const assignmentFilter = typeof req.query.assignment === 'string' && ['all', 'unassigned', 'assigned'].includes(req.query.assignment) ? req.query.assignment as 'all' | 'unassigned' | 'assigned' : 'all';
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    return res.status(200).json({ clients: await listClientAllocationPool({ query, limit, offset, assignmentFilter, professionalUserId: '' }) });
  } catch (error) { return respondError(res, error, 'ASSIGNMENT_CLIENT_LIST_FAILED'); }
});

delegatedRouter.get('/professional-assignments/professionals', requireDelegatedAuthority('fiteatsy.client.assignment.read', 'client_assignment', 'platform_owner'), async (req, res) => {
  try {
    const type = typeof req.query.type === 'string' && ['CONSULTANT', 'PRACTITIONER', 'MENTOR'].includes(req.query.type) ? req.query.type as ProfessionalType : undefined;
    // Platform-owner allocation is an internal-care operation. External-practice
    // consultants are connected by the client through the governed consent flow.
    return res.status(200).json({ professionals: await discoverProfessionalsForAssignment(type, true) });
  } catch (error) { return respondError(res, error, 'ASSIGNMENT_PROFESSIONAL_LIST_FAILED'); }
});

delegatedRouter.get('/external-practice-referrals/professionals', requireDelegatedAuthority('fiteatsy.client.assignment.read', 'external_practice_referral', 'platform_owner'), async (_req, res) => {
  try { return res.status(200).json({ professionals: await discoverExternalPracticeProfessionals() }); }
  catch (error) { return respondError(res, error, 'EXTERNAL_PRACTICE_LIST_FAILED'); }
});

delegatedRouter.post('/external-practice-referrals', requireDelegatedAuthority('fiteatsy.client.assign', 'external_practice_referral', 'platform_owner'), async (req, res) => {
  const parsed = externalPracticeReferralSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', message: 'External practice referral contains invalid fields.', details: assignmentValidationDetails(parsed.error) });
  try {
    const actorReference = `zestiva:${actorId(req)}`;
    const result = await executeDelegatedIdempotently({ operation: 'external_practice_referral', key: req.header('idempotency-key') || '', execute: async () => {
      const assignment = await createExternalPracticeReferral({ ...parsed.data, actorUserId: null, actorReference });
      if (!assignment) throw Object.assign(new Error('The client or external practice is not an eligible active identity.'), { status: 400, code: 'INVALID_EXTERNAL_REFERRAL_TARGET' });
      return { assignment, connectionState: 'PENDING_CLIENT_CONNECTION', consentState: 'NOT_GRANTED' };
    }});
    return res.status(result.replayed ? 200 : 201).json({ ...result.value, idempotentReplay: result.replayed });
  } catch (error) {
    if (error instanceof ReassignmentRequiredError) return res.status(409).json({ error: 'REASSIGNMENT_CONFIRMATION_REQUIRED', currentAssignment: error.currentAssignment });
    return respondError(res, error, 'EXTERNAL_PRACTICE_REFERRAL_FAILED');
  }
});

delegatedRouter.post('/platform-consultant-referrals', requireDelegatedAuthority('fiteatsy.client.assign', 'platform_consultant_referral', 'platform_owner'), async (req, res) => {
  const correlationId = req.header('x-correlation-id')?.trim() || crypto.randomUUID();
  res.setHeader('x-correlation-id', correlationId);
  const parsed = platformConsultantReferralSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', message: 'Platform Consultant referral contains invalid fields.', details: assignmentValidationDetails(parsed.error) });
  try {
    const actorReference = `zestiva:${actorId(req)}`;
    const result = await executeDelegatedIdempotently({ operation: 'platform_consultant_referral', key: req.header('idempotency-key') || '', execute: async () => {
      const assignment = await createPlatformConsultantReferral({ ...parsed.data, actorUserId: null, actorReference, correlationId });
      if (!assignment) throw Object.assign(new Error('The client or Consultant Platform identity is not eligible for this assignment scope.'), { status: 400, code: 'INVALID_PLATFORM_CONSULTANT_TARGET' });
      return { assignment, connectionState: 'PENDING_CLIENT_CONNECTION', consentState: 'NOT_GRANTED' };
    }});
    return res.status(result.replayed ? 200 : 201).json({ ...result.value, idempotentReplay: result.replayed });
  } catch (error) {
    if (error instanceof ReassignmentRequiredError) return res.status(409).json({ error: 'REASSIGNMENT_CONFIRMATION_REQUIRED', currentAssignment: error.currentAssignment });
    return respondError(res, error, 'PLATFORM_CONSULTANT_REFERRAL_FAILED');
  }
});

delegatedRouter.get('/professional-assignments', requireDelegatedAuthority('fiteatsy.client.assignment.read', 'client_assignment', 'platform_owner'), async (_req, res) => {
  try { return res.status(200).json({ assignments: await listProfessionalAssignments() }); }
  catch (error) { return respondError(res, error, 'ASSIGNMENT_LIST_FAILED'); }
});

delegatedRouter.post('/professional-assignments', requireDelegatedAuthority('fiteatsy.client.assign', 'client_assignment', 'platform_owner'), async (req, res) => {
  const parsed = professionalAssignmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', message: 'Assignment request contains invalid fields.', details: assignmentValidationDetails(parsed.error) });
  try {
    const actorReference = `zestiva:${actorId(req)}`;
    const result = await executeDelegatedIdempotently({ operation: 'professional_assignment', key: req.header('idempotency-key') || '', execute: async () => {
      const assignment = await createProfessionalAssignment({ ...parsed.data, actorUserId: null, actorReference });
      if (!assignment) throw Object.assign(new Error('The client or professional is not an eligible active Fiteatsy identity.'), { status: 400, code: 'INVALID_ASSIGNMENT_TARGET' });
      return { assignment };
    }});
    return res.status(result.replayed ? 200 : 201).json({ ...result.value, idempotentReplay: result.replayed });
  } catch (error) {
    if (error instanceof ReassignmentRequiredError) return res.status(409).json({ error: 'REASSIGNMENT_CONFIRMATION_REQUIRED', currentAssignment: error.currentAssignment });
    return respondError(res, error, 'ASSIGNMENT_CREATE_FAILED');
  }
});

delegatedRouter.post('/professional-assignments/batch', requireDelegatedAuthority('fiteatsy.client.assign', 'client_assignment', 'platform_owner'), async (req, res) => {
  const parsed = professionalAssignmentBatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', message: 'Assignment request contains invalid fields.', details: assignmentValidationDetails(parsed.error) });
  try {
    const actorReference = `zestiva:${actorId(req)}`;
    const result = await executeDelegatedIdempotently({ operation: 'professional_assignment_batch', key: req.header('idempotency-key') || '', execute: async () => {
      const assignments = await createProfessionalAssignmentsBatch({ ...parsed.data, actorUserId: null, actorReference });
      if (!assignments) throw Object.assign(new Error('One or more assignment targets are not eligible active Fiteatsy identities.'), { status: 400, code: 'INVALID_ASSIGNMENT_TARGET' });
      return { assignments };
    }});
    return res.status(result.replayed ? 200 : 201).json({ ...result.value, idempotentReplay: result.replayed });
  } catch (error) {
    if (error instanceof ReassignmentRequiredError) return res.status(409).json({ error: 'REASSIGNMENT_CONFIRMATION_REQUIRED', currentAssignment: error.currentAssignment });
    return respondError(res, error, 'ASSIGNMENT_BATCH_FAILED');
  }
});

delegatedRouter.delete('/professional-assignments/:assignmentId', requireDelegatedAuthority('fiteatsy.client.assignment.revoke', 'client_assignment', 'platform_owner'), async (req, res) => {
  try {
    const assignment = await revokeProfessionalAssignment(String(req.params.assignmentId), null, typeof req.body?.reason === 'string' ? req.body.reason : undefined, `zestiva:${actorId(req)}`);
    if (!assignment) return res.status(404).json({ error: 'ASSIGNMENT_NOT_FOUND' });
    return res.status(200).json({ assignment });
  } catch (error) { return respondError(res, error, 'ASSIGNMENT_REVOKE_FAILED'); }
});

delegatedRouter.post('/qa-identities/:userId/deactivate', requireDelegatedAuthority('fiteatsy.qa.identity.deactivate', 'qa_provisioning'), async (req, res) => {
  const parsed = reasonSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const result = await deactivateQaIdentity({ actorUserId: actorId(req), userId: String(req.params.userId), reason: correlationReason(req, parsed.data.reason) });
    if (!result) return res.status(404).json({ error: 'QA_IDENTITY_NOT_FOUND', message: 'Active QA identity was not found.' });
    return res.status(200).json(result);
  } catch (error) { return respondError(res, error, 'QA_DEACTIVATION_FAILED'); }
});

delegatedRouter.post('/qa-identities/:userId/onboarding/reset', requireDelegatedAuthority('fiteatsy.qa.onboarding.reset', 'qa_provisioning'), async (req, res) => {
  const parsed = reasonSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT', details: parsed.error.flatten() });
  try {
    const result = await resetQaOnboarding({ actorUserId: actorId(req), userId: String(req.params.userId), reason: correlationReason(req, parsed.data.reason) });
    if (!result) return res.status(404).json({ error: 'QA_CLIENT_NOT_FOUND', message: 'Active QA client was not found.' });
    return res.status(200).json(result);
  } catch (error) { return respondError(res, error, 'QA_ONBOARDING_RESET_FAILED'); }
});
