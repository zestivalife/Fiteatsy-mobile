import { apiFetch } from './apiClient';

export const CARE_PERIODS = [7, 30, 90] as const;
export type CarePeriod = (typeof CARE_PERIODS)[number];
export type CareEvidenceScope = 'HEALTH_SUMMARY' | 'MEASUREMENTS' | 'BIOMARKERS' | 'DIET_PLANS' | 'PROFILE';
export type CareEvidenceKind = 'score' | 'mind_check_in' | 'observation' | 'nutrition' | 'medication' | 'biomarker' | 'report' | 'profile' | 'timeline';

export type CareEvidence = {
  id: string;
  kind: CareEvidenceKind;
  scope: CareEvidenceScope;
  title: string;
  summary: string;
  occurredAtISO: string | null;
  healthDay: string | null;
  source: string;
};

export type CareScore = {
  id: string;
  scoreType: string;
  scoreValue: number | null;
  scoreStatus: string;
  confidence: number;
  calculatedAtISO: string;
  calculationVersion: string;
  healthDay: string | null;
} | null;

export type CareInsight = {
  id: string;
  domain: string;
  state: 'AVAILABLE' | 'PARTIAL' | 'NOT_AVAILABLE';
  title: string;
  detail: string;
  evidenceIds: string[];
};

export type CareCalculation = {
  id: string;
  title: string;
  state: 'AVAILABLE' | 'PARTIAL' | 'NOT_AVAILABLE';
  current: { value: number; unit: string } | null;
  previous: { value: number; unit: string } | null;
  change: { value: number; unit: string } | null;
  period: { startDay: string; endDay: string; previousStartDay: string; previousEndDay: string; days: CarePeriod };
  coverage: { observedDays: number; expectedDays: number | null; metricTypes: string[] };
  evidenceIds: string[];
  methodologyVersion: string;
  calculatedAtISO: string;
  limitations: string[];
};

export type CareCrossDomainInsight = {
  id: string;
  title: string;
  detail: string;
  evidenceIds: string[];
  limitations: string[];
};

export type CareNextAction = {
  id: string;
  title: string;
  detail: string;
  destination: 'HEALTH_DATA' | 'NUTRITION' | 'MEDICATION' | 'ASSESSMENT' | 'CARE_MESSAGES' | 'REPORTS';
  evidenceIds: string[];
};

export type CareOverview = {
  range: { startDay: string; endDay: string; periodDays: CarePeriod };
  generatedAtISO: string;
  scores: CareScore[];
  consistency: { scoreDays: number; sourceDays: number; availableMetricTypes: string[] };
  insights: CareInsight[];
  calculations: CareCalculation[];
  crossDomainInsights: CareCrossDomainInsight[];
  nextActions: CareNextAction[];
  trends: Array<{ scoreType: string; values: Array<{ healthDay: string | null; scoreValue: number | null; scoreStatus: string; calculatedAtISO: string; calculationVersion: string }> }>;
  nutrition: { planAdherencePercent?: number | null; completedMeals?: number | null; totalMeals?: number | null } | null;
  medication: { activeMedicationCount?: number; adherencePercent?: number | null } | null;
  reports: { count: number; latestEvidenceIds: string[] };
  body: { biomarkerCount: number; latestEvidenceIds: string[] };
  profile: { evidenceId: string; wellnessGoals?: string[]; updatedAtISO: string } | null;
  timeline: Array<{ id: string; title: string; occurredAtISO: string; kind: string }>;
  evidence: CareEvidence[];
};

export type CareMessageRecipient = {
  connectionId: string;
  consultant: { display_name?: string | null; headline?: string | null; profile_photo_url?: string | null } | null;
  scopes: CareEvidenceScope[];
  connectedAt: string;
};

export type CareMessage = {
  id: string;
  sender: 'CLIENT' | 'CONSULTANT';
  text: string;
  created_at: string | null;
  evidence_references: Array<Pick<CareEvidence, 'id' | 'kind' | 'scope'>>;
  read_at?: string | null;
  template_id?: string | null;
};

export type CareMessageTemplate = { id: string; label: string; body: string; category?: string; version?: string };

export type CareMessageBundle = {
  conversation: { id: string; connection_id?: string } | null;
  messages: CareMessage[];
  unread_count: number;
  client_quota: { limit: number; used: number; remaining: number; day: string; next_reset_at?: string | null } | null;
  page: { limit: number; next_cursor: string | null; has_more: boolean } | null;
};

const query = (period: CarePeriod, healthDay?: string) => {
  const values = new URLSearchParams({ period: String(period) });
  if (healthDay) values.set('healthDay', healthDay);
  return values.toString();
};

export const getCareOverview = (period: CarePeriod, healthDay?: string) =>
  apiFetch<{ item: CareOverview }>(`/v1/care/overview?${query(period, healthDay)}`);

export const getCareEvidence = (evidenceId: string, healthDay?: string) =>
  apiFetch<{ item: CareEvidence }>(`/v1/care/evidence/${encodeURIComponent(evidenceId)}?${query(7, healthDay)}`);

export const listCareMessageRecipients = () =>
  apiFetch<{ items: CareMessageRecipient[] }>('/v1/care/messages/recipients');

export const getCareMessages = (connectionId: string, input: { limit?: number; before?: string } = {}) => {
  const values = new URLSearchParams();
  if (input.limit != null) values.set('limit', String(input.limit));
  if (input.before) values.set('before', input.before);
  const encoded = values.toString();
  const suffix = encoded ? `?${encoded}` : '';
  return apiFetch<CareMessageBundle>(`/v1/care/messages/${encodeURIComponent(connectionId)}${suffix}`);
};

export const getCareMessageTemplates = (connectionId: string) =>
  apiFetch<{ items: CareMessageTemplate[] }>(`/v1/care/messages/${encodeURIComponent(connectionId)}/templates`);

export const getCareUnreadCount = () =>
  apiFetch<{ unreadCount: number }>('/v1/care/messages/unread');

export const markCareMessagesRead = (connectionId: string) =>
  apiFetch<{ markedRead: number }>(`/v1/care/messages/${encodeURIComponent(connectionId)}/read`, { method: 'POST' });

export const sendCareMessage = (input: { connectionId: string; text: string; evidenceIds: string[]; idempotencyKey: string; templateId?: string }) =>
  apiFetch<CareMessageBundle>('/v1/care/messages', {
    method: 'POST',
    body: JSON.stringify(input),
    retryPolicy: 'idempotent',
    idempotencyKey: input.idempotencyKey
  });

export const createCareIdempotencyKey = () => {
  const next = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${next()}${next()}-${next()}-4${next().slice(1)}-${((8 + Math.floor(Math.random() * 4)).toString(16))}${next().slice(1)}-${next()}${next()}${next()}`;
};
