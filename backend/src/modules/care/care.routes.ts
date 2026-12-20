import { type NextFunction, type Response, Router } from 'express';
import { z } from 'zod';
import { getAuthenticatedAccount, requireAuthenticatedAccount } from '../auth/auth.middleware.js';
import { ExternalConsultantError, requestExternalConsultantApi } from '../external-consultants/external-consultants.service.js';
import type { ClientOwnershipContext } from '../platform/platform.types.js';
import { CARE_PERIODS, careEvidenceScopeForId, getCareEvidence, getCareOverview, type CarePeriodDays } from './care.service.js';

export const careRouter = Router();
careRouter.use(requireAuthenticatedAccount);

const rangeQuery = z.object({
  period: z.coerce.number().int().refine((value) => CARE_PERIODS.includes(value as CarePeriodDays), 'Unsupported Care period.').default(7),
  healthDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});
const connectionId = z.string().uuid();
const messageHistoryQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  before: z.string().uuid().optional()
});
const messageSchema = z.object({
  connectionId,
  text: z.string().min(1).max(1_000),
  evidenceIds: z.array(z.string().min(3).max(200)).max(5).default([]),
  idempotencyKey: z.string().uuid(),
  templateId: z.string().min(1).max(80).optional()
}).strict();

const ownerFor = (account: ReturnType<typeof getAuthenticatedAccount>): ClientOwnershipContext & { tenantId: string } => ({
  accountId: account.accountId,
  clientId: account.client.id,
  tenantId: account.client.tenantId
});
const currentHealthDay = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const unicodeCodePointCount = (value: string) => Array.from(value).length;
type RemoteCareMessage = {
  id?: unknown;
  sender_type?: unknown;
  body?: unknown;
  sent_at?: unknown;
  evidence_references?: unknown;
  read_at?: unknown;
  template_id?: unknown;
};
const toCareMessage = (value: RemoteCareMessage) => ({
  id: String(value.id ?? ''),
  sender: value.sender_type === 'CONSULTANT' ? 'CONSULTANT' : 'CLIENT',
  text: typeof value.body === 'string' ? value.body : '',
  created_at: typeof value.sent_at === 'string' ? value.sent_at : null,
  read_at: typeof value.read_at === 'string' ? value.read_at : null,
  template_id: typeof value.template_id === 'string' ? value.template_id : null,
  evidence_references: Array.isArray(value.evidence_references) ? value.evidence_references : []
});
const toCareMessageBundle = (value: Record<string, unknown>) => ({
  conversation: typeof value.conversation_id === 'string' ? { id: value.conversation_id } : null,
  messages: Array.isArray(value.messages) ? value.messages.map((item) => toCareMessage((item ?? {}) as RemoteCareMessage)) : [],
  unread_count: typeof value.unread_count === 'number' ? value.unread_count : 0,
  client_quota: value.client_quota && typeof value.client_quota === 'object' ? value.client_quota : null,
  page: value.page && typeof value.page === 'object' ? value.page : null
});
const toCareTemplates = (value: Record<string, unknown>) => ({
  items: Array.isArray(value.items) ? value.items.flatMap((item) => {
    const template = item && typeof item === 'object' ? item as Record<string, unknown> : null;
    return template && typeof template.id === 'string' && typeof template.label === 'string' && typeof template.body === 'string'
      ? [{ id: template.id, label: template.label, body: template.body, ...(typeof template.category === 'string' ? { category: template.category } : {}), ...(typeof template.version === 'string' ? { version: template.version } : {}) }]
      : [];
  }) : []
});
const handleExternalError = (res: Response, next: NextFunction, error: unknown) => error instanceof ExternalConsultantError
  ? res.status(error.status).json({ error: error.code, message: error.message, retryable: error.retryable })
  : next(error);

careRouter.get('/overview', async (req, res, next) => {
  const parsed = rangeQuery.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_CARE_RANGE', details: parsed.error.flatten() });
  try {
    return res.status(200).json({ item: await getCareOverview(ownerFor(getAuthenticatedAccount(req)), { periodDays: parsed.data.period as CarePeriodDays, healthDay: parsed.data.healthDay ?? currentHealthDay() }) });
  } catch (error) { return next(error); }
});

careRouter.get('/evidence/:evidenceId', async (req, res, next) => {
  const query = rangeQuery.safeParse(req.query);
  if (!query.success || typeof req.params.evidenceId !== 'string' || req.params.evidenceId.length > 200) return res.status(400).json({ error: 'INVALID_CARE_EVIDENCE_REQUEST' });
  try {
    const item = await getCareEvidence(ownerFor(getAuthenticatedAccount(req)), req.params.evidenceId, query.data.healthDay ?? currentHealthDay());
    return item ? res.status(200).json({ item }) : res.status(404).json({ error: 'CARE_EVIDENCE_NOT_FOUND', message: 'That Care evidence is not available for this account.' });
  } catch (error) { return next(error); }
});

careRouter.get('/messages/recipients', async (req, res, next) => {
  try {
    const data = await requestExternalConsultantApi<{ connections?: Array<Record<string, unknown>> }>(getAuthenticatedAccount(req), '/api/v1/fiteatsy-connections');
    const items = (data.connections ?? []).filter((connection) => connection.state === 'ACTIVE').map((connection) => ({ connectionId: connection.id, consultant: connection.consultant, scopes: connection.consented_scopes, connectedAt: connection.connected_at }));
    return res.status(200).json({ items });
  } catch (error) { return handleExternalError(res, next, error); }
});

careRouter.get('/messages/unread', async (req, res, next) => {
  try {
    const data = await requestExternalConsultantApi<Record<string, unknown>>(getAuthenticatedAccount(req), '/api/v1/fiteatsy-connections/care-unread');
    return res.status(200).json({ unreadCount: typeof data.unread_count === 'number' ? data.unread_count : 0 });
  } catch (error) { return handleExternalError(res, next, error); }
});

careRouter.get('/messages/:connectionId/templates', async (req, res, next) => {
  const parsed = connectionId.safeParse(req.params.connectionId);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_CARE_CONNECTION' });
  try {
    const data = await requestExternalConsultantApi<Record<string, unknown>>(getAuthenticatedAccount(req), `/api/v1/fiteatsy-connections/${encodeURIComponent(parsed.data)}/care-message-templates`);
    return res.status(200).json(toCareTemplates(data));
  } catch (error) { return handleExternalError(res, next, error); }
});

careRouter.get('/messages/:connectionId', async (req, res, next) => {
  const parsed = connectionId.safeParse(req.params.connectionId);
  const query = messageHistoryQuery.safeParse(req.query);
  if (!parsed.success || !query.success) return res.status(400).json({ error: 'INVALID_CARE_MESSAGE_HISTORY' });
  try {
    const search = new URLSearchParams({ limit: String(query.data.limit) });
    if (query.data.before) search.set('before', query.data.before);
    const data = await requestExternalConsultantApi<Record<string, unknown>>(getAuthenticatedAccount(req), `/api/v1/fiteatsy-connections/${encodeURIComponent(parsed.data)}/care-messages?${search.toString()}`);
    return res.status(200).json(toCareMessageBundle(data));
  } catch (error) { return handleExternalError(res, next, error); }
});

careRouter.post('/messages/:connectionId/read', async (req, res, next) => {
  const parsed = connectionId.safeParse(req.params.connectionId);
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_CARE_CONNECTION' });
  try {
    const data = await requestExternalConsultantApi<Record<string, unknown>>(getAuthenticatedAccount(req), `/api/v1/fiteatsy-connections/${encodeURIComponent(parsed.data)}/care-messages/read`, { method: 'POST' });
    return res.status(200).json({ markedRead: typeof data.marked_read === 'number' ? data.marked_read : 0 });
  } catch (error) { return handleExternalError(res, next, error); }
});

careRouter.post('/messages', async (req, res, next) => {
  const parsed = messageSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: 'INVALID_CARE_MESSAGE', details: parsed.error.flatten() });
  const text = parsed.data.text.trim();
  const characterCount = unicodeCodePointCount(text);
  if (!text || characterCount > 160) return res.status(400).json({ error: 'CARE_MESSAGE_LENGTH_INVALID', message: 'Messages must contain 1 to 160 Unicode characters.' });
  const account = getAuthenticatedAccount(req);
  const healthDay = currentHealthDay();
  try {
    const evidence = await careEvidenceScopeForId(ownerFor(account), parsed.data.evidenceIds, healthDay);
    if (!evidence) return res.status(404).json({ error: 'CARE_EVIDENCE_NOT_FOUND', message: 'One or more selected health references are unavailable for this account.' });
    const recipientData = await requestExternalConsultantApi<{ connections?: Array<{ id?: unknown; state?: unknown; consented_scopes?: unknown }> }>(account, '/api/v1/fiteatsy-connections');
    const connection = (recipientData.connections ?? []).find((item) => item.id === parsed.data.connectionId && item.state === 'ACTIVE');
    if (!connection) return res.status(403).json({ error: 'CARE_RECIPIENT_NOT_AUTHORIZED', message: 'Choose an active existing consultant connection.' });
    const scopes = new Set(Array.isArray(connection.consented_scopes) ? connection.consented_scopes.filter((value): value is string => typeof value === 'string') : []);
    if (evidence.some((item) => !scopes.has(item.scope))) return res.status(403).json({ error: 'CARE_EVIDENCE_SCOPE_NOT_AUTHORIZED', message: 'The selected evidence is not covered by this existing consultant connection.' });
    const data = await requestExternalConsultantApi<Record<string, unknown>>(account, `/api/v1/fiteatsy-connections/${encodeURIComponent(parsed.data.connectionId)}/care-messages`, {
      method: 'POST', idempotencyKey: parsed.data.idempotencyKey,
      body: { text, character_count: characterCount, character_count_method: 'UNICODE_CODE_POINTS_V1', ...(parsed.data.templateId ? { template_id: parsed.data.templateId } : {}), evidence_references: evidence.map((item) => ({ id: item.id, kind: item.kind, scope: item.scope })) }
    });
    return res.status(201).json(toCareMessageBundle(data));
  } catch (error) { return handleExternalError(res, next, error); }
});
