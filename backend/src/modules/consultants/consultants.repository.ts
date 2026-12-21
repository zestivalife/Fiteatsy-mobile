import { pool } from '../../db/pool.js';
import { createOrResolveClientForAccount } from '../client/client.repository.js';
import { recordTenantResolutionPath, resolveActiveTenantContextForUserId } from '../tenancy/tenant-context.js';
import type { HealthCalculationInput, HealthMetrics } from '../health/health-calculations.service.js';
import { toCanonicalDateOnly } from '../../utils/date-only.js';
import {
  compareBiomarkerObservations,
  deriveBiomarkerClinicalStatus,
  type BiomarkerClinicalStatus,
  type BiomarkerComparisonStatus
} from '../biomarkers/biomarker-clinical-semantics.js';
import {
  CONSULTANT_ACCESS_POLICY_VERSION,
  CONSULTANT_ACCESS_PRODUCT,
  consultantAssignmentSqlPredicate
} from '../consultant-access/consultant-access.repository.js';

type ConsultantOnboardingProjection = {
  age?: number | null;
  gender?: string | null;
  height: number | null;
  weight: number | null;
  goal: string | null;
  activityLevel: string | null;
  dietPreference: string | null;
  medicalConditions: string[] | null;
  lifestyle: {
    sleepHours: number | null;
    sleepGoalHours: number | null;
    sleepQuality: string | null;
    stressLevel: string | null;
    smoking: string | null;
    alcohol: string | null;
    exerciseFrequency: string | null;
  };
  nutrition: {
    dietaryPreference: string | null;
    preferredCuisines: string[];
    foodAllergies: string[];
    foodDislikes: string[];
    mealFrequency: number | null;
    waterIntakeLiters: number | null;
  };
  healthHistory: {
    diabetes: string | null;
    hypertension: string | null;
    thyroid: string | null;
    pcos: string | null;
    cholesterol: string | null;
    heartConditions: string | null;
    pregnancy: string | null;
    breastfeeding: string | null;
    previousConditions: string[];
    previousSurgeries: string[];
    familyMedicalHistory: string[];
    medications: string[];
    medicalNotes: string | null;
  };
};

export type ConsultantClientListRecord = {
  clientId: string;
  name: string;
  registeredAt: string;
  registrationDate: string;
  status: string;
  accountStatus: string;
  assignment: {
    id: string;
    professionalType: string;
    relationshipType: string;
    status: 'active';
    startsAt: string | null;
    endsAt: string | null;
  };
  consentStatus: 'GRANTED' | 'HEALTH_ACCESS_REQUIRED' | 'REVOKED' | 'EXPIRED';
};

export type ConsultantClientProfileRecord = {
  client: {
    id: string;
    name: string;
    email: string | null;
    mobile: string | null;
    mobileNumberMasked: string | null;
    registrationDate: string;
    status: string;
    accountStatus: string;
    dob: string | null;
    age: number | null;
    gender: string | null;
  };
  onboarding: ConsultantOnboardingProjection;
  healthProfile: {
    biomarkerStatus: string | null;
    reportsCount: number;
    lastHealthUpdate: string | null;
    profileCompleted: boolean;
  };
  healthMetrics?: HealthMetrics;
  biomarkers?: ConsultantBiomarkerSummary[];
};

export type ConsultantBiomarkerSummary = {
  biomarkerId: string;
  name: string;
  canonicalMarkerName: string;
  rawMarkerName: string | null;
  sourceReportId: string | null;
  value: number;
  unit: string;
  validationStatus: string;
  clinicalStatus: BiomarkerClinicalStatus;
  referenceRange: string | null;
  confidence: number;
  testDate: string;
  comparisonStatus: BiomarkerComparisonStatus;
  previousValue: number | null;
  previousUnit: string | null;
  previousReferenceRange: string | null;
  previousClinicalStatus: BiomarkerClinicalStatus | null;
  previousSourceReportId: string | null;
  previousTestDate: string | null;
  source: ConsultantBiomarkerSource;
  createdAtISO: string;
  history: ConsultantBiomarkerHistoryItem[];
};

export type ConsultantBiomarkerSource = {
  type: 'lab_report' | 'manual_entry';
  label: 'Lab Report' | 'Manual Entry';
  reportId: string | null;
  reportDate: string | null;
  labName: string | null;
  fileName: string | null;
};

export type ConsultantBiomarkerHistoryItem = {
  observationId: string;
  value: number;
  unit: string;
  referenceRange: string | null;
  validationStatus: string;
  clinicalStatus: BiomarkerClinicalStatus;
  testDate: string;
  rawMarkerName: string | null;
  source: ConsultantBiomarkerSource;
  createdAtISO: string;
};

export type ConsultantReportSummary = {
  id: string;
  reportType: string;
  originalFilename: string;
  processingStatus: string;
  reportDate: string | null;
  labName: string | null;
  fileSize: number;
  uploadedAt: string;
  updatedAt: string;
  biomarkers: Array<{
    biomarkerId: string;
    canonicalMarkerName: string;
    rawMarkerName: string | null;
    sourceReportId: string;
    value: number;
    unit: string;
    validationStatus: string;
    clinicalStatus: BiomarkerClinicalStatus;
    referenceRange: string | null;
    confidence: number;
    testDate: string;
  }>;
};

export type ConsultantWearableMetricSummary = {
  metricType: string;
  latestValue: number;
  unit: string;
  measuredAt: string;
  sourceProvider: string;
  acceptedRecords: number;
  calculatedResult?: {
    healthDay: string;
    methodologyVersion: string;
    resultRevision: number;
    availabilityStatus: string;
  };
};

export type ConsultantWearableSummary = {
  connected: boolean;
  lastSyncedAt: string | null;
  dataSources: string[];
  recordsCount: number;
  calculatedResultsCount?: number;
  latestMetrics: ConsultantWearableMetricSummary[];
};

export type ConsultantTimelineEvent = {
  type: string;
  title: string;
  detail: string;
  timestamp: string;
  source: 'account' | 'profile' | 'report' | 'biomarker' | 'wearable';
};

export type ConsultantClientProfileContext = {
  accountId: string;
  internalClientId: string;
  profile: ConsultantClientProfileRecord;
  calculationInput: HealthCalculationInput;
};

export type ConsultantAssignedClientContext = {
  accountId: string;
  internalClientId: string;
  publicClientId: string;
  name: string;
  email: string | null;
  mobileNumberMasked: string | null;
  assignedConsultantId: string | null;
};

export type ConsultantClientSyncDiagnostics = {
  totalUsersFound: number;
  clientsMapped: number;
  missingClientMappings: number;
  inactiveClientMappings: number;
  activeHealthProfiles: number;
};

const AUTHENTICATED_USER_EXCLUSION_ROLES = ['consultant', 'practitioner', 'admin', 'super_admin'];
const ADDITIONAL_STAFF_ROLE_EXCLUSION_SQL =
  "and lower(coalesce(u.role, 'user')) not in ('provider', 'dietician', 'senior_consultant', 'mentor', 'platform_owner')";
// Client conversion is intentionally allow-listed. A deny-list can silently
// turn a newly introduced workforce role into a client, which would expose
// that identity to assignment and care workflows.
const CLIENT_ACCOUNT_ROLES = ['user', 'client'];
const PROTECTED_REPORT_STATUSES_PARAMETER = CLIENT_ACCOUNT_ROLES.length + 1;
const PROTECTED_CLIENT_IDENTIFIER_PARAMETER = CLIENT_ACCOUNT_ROLES.length + 2;
const PROTECTED_CONSULTANT_PARAMETER = CLIENT_ACCOUNT_ROLES.length + 3;
const PROTECTED_PROFESSIONAL_TYPE_PARAMETER = CLIENT_ACCOUNT_ROLES.length + 4;
const PUBLISHED_REPORT_STATUSES = ['PUBLISHED', 'PARTIALLY_VALIDATED'];

const toIso = (value: unknown) => {
  if (value == null) return null;
  return new Date(String(value)).toISOString();
};

const toNumberOrNull = (value: unknown) => {
  if (value == null) return null;
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
};

const toStringArray = (value: unknown) => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item));
};

const firstString = (value: unknown) => {
  const items = toStringArray(value);
  return items[0] ?? null;
};

const maskMobileNumber = (value: unknown) => {
  if (value == null) return null;
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length <= 4) return digits;
  return `${'*'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
};

const profileCompleted = (row: Record<string, unknown>) =>
  Boolean(row.health_profile_id) &&
  Boolean(row.gender) &&
  (row.age != null || row.date_of_birth_iso != null) &&
  row.height_cm != null &&
  row.current_weight_kg != null;

const mapOnboardingProjection = (row: Record<string, unknown>): ConsultantOnboardingProjection => ({
  height: toNumberOrNull(row.height_cm),
  weight: toNumberOrNull(row.current_weight_kg),
  goal: firstString(row.wellness_goals),
  activityLevel: row.activity_level == null ? null : String(row.activity_level),
  dietPreference: row.diet_type == null ? null : String(row.diet_type),
  medicalConditions: row.health_profile_id ? toStringArray(row.primary_conditions) : null,
  lifestyle: {
    sleepHours: toNumberOrNull(row.sleep_hours),
    sleepGoalHours: toNumberOrNull(row.sleep_goal_hours),
    sleepQuality: row.sleep_quality_label == null ? null : String(row.sleep_quality_label),
    stressLevel: row.stress_level_label == null ? null : String(row.stress_level_label),
    smoking: row.smoking_status == null ? null : String(row.smoking_status),
    alcohol: row.alcohol_frequency == null ? null : String(row.alcohol_frequency),
    exerciseFrequency: row.exercise_frequency == null ? null : String(row.exercise_frequency)
  },
  nutrition: {
    dietaryPreference: row.diet_type == null ? null : String(row.diet_type),
    preferredCuisines: toStringArray(row.preferred_cuisines),
    foodAllergies: toStringArray(row.food_allergies),
    foodDislikes: toStringArray(row.foods_disliked),
    mealFrequency: toNumberOrNull(row.meals_per_day),
    waterIntakeLiters: toNumberOrNull(row.water_intake_liters)
  },
  healthHistory: {
    diabetes: row.diabetes_status == null ? null : String(row.diabetes_status),
    hypertension: row.hypertension_status == null ? null : String(row.hypertension_status),
    thyroid: row.thyroid_status == null ? null : String(row.thyroid_status),
    pcos: row.pcos_status == null ? null : String(row.pcos_status),
    cholesterol: row.cholesterol_status == null ? null : String(row.cholesterol_status),
    heartConditions: row.heart_condition_status == null ? null : String(row.heart_condition_status),
    pregnancy: row.pregnancy_status == null ? null : String(row.pregnancy_status),
    breastfeeding: row.breastfeeding_status == null ? null : String(row.breastfeeding_status),
    previousConditions: toStringArray(row.previous_conditions),
    previousSurgeries: toStringArray(row.previous_surgeries),
    familyMedicalHistory: toStringArray(row.family_history_conditions),
    medications: toStringArray(row.current_medicines),
    medicalNotes: row.medical_notes == null ? null : String(row.medical_notes)
  }
});

const eligibleUserPredicate = `
  u.deleted_at is null
  and lower(coalesce(u.status, '')) = 'active'
  and lower(coalesce(u.role, 'user')) in (${CLIENT_ACCOUNT_ROLES.map((_, index) => `$${index + 1}`).join(', ')})
`;

// A canonical mobile client can later receive an operational role without
// ceasing to be a client. Keep the strict eligibility predicate for discovery
// and backfill, but allow an explicitly assigned canonical client through the
// Consultant projection. The surrounding assignment clause still scopes the
// record to the authenticated Consultant.
const consultantVisibleUserPredicate = `
  u.deleted_at is null
  and lower(coalesce(u.status, '')) = 'active'
  and (
    lower(coalesce(u.role, 'user')) in (${CLIENT_ACCOUNT_ROLES.map((_, index) => `$${index + 1}`).join(', ')})
    or exists (
      select 1
      from consultant_client_assignments role_client_assignment
      where role_client_assignment.client_user_id = u.id
        and role_client_assignment.product = 'FITEATSY'
        and role_client_assignment.professional_type = 'CONSULTANT'
        and role_client_assignment.status = 'active'
    )
  )
`;

const protectedClientSelect = `
  select
    c.id as internal_client_id,
    c.fiteatsy_client_id,
    c.status as client_status,
    u.id as account_user_id,
    u.name,
    u.email_normalized,
    u.mobile_number_normalized,
    u.status as account_status,
    u.created_at as registered_at,
    greatest(
      coalesce(u.last_login_at, session_stats.last_session_at),
      coalesce(session_stats.last_session_at, u.last_login_at)
    ) as last_active_at,
    hp.id as health_profile_id,
    hp.date_of_birth_iso,
    coalesce(hp.calculated_age, extract(year from age(now(), hp.date_of_birth_iso))::int) as age,
    hp.gender,
    hp.height_cm,
    hp.current_weight_kg,
    hp.waist_cm,
    hp.hip_cm,
    hp.neck_cm,
    hp.wellness_goals,
    hp.activity_level,
    hp.diet_type,
    hp.primary_conditions,
    hp.preferred_cuisines,
    hp.food_allergies,
    hp.foods_disliked,
    hp.current_medicines,
    hp.previous_conditions,
    hp.medical_notes,
    hp.pregnancy_status,
    hp.breastfeeding_status,
    hp.sleep_hours,
    hp.sleep_goal_hours,
    hp.sleep_quality_label,
    hp.water_intake_liters,
    hp.meals_per_day,
    hp.smoking_status,
    hp.alcohol_frequency,
    hp.exercise_frequency,
    hp.stress_level_label,
    hp.family_history_conditions,
    hp.pcos_status,
    hp.thyroid_status,
    hp.diabetes_status,
    hp.hypertension_status,
    hp.cholesterol_status,
    hp.heart_condition_status,
    hp.previous_surgeries,
    report_stats.reports_count,
    active_subscription.subscription_status,
    active_subscription.subscription_plan_name,
    active_subscription.subscription_status is not null as subscription_active,
    case
      when hp.updated_at is null and report_stats.last_report_at is null then null
      else greatest(
        coalesce(hp.updated_at, report_stats.last_report_at),
        coalesce(report_stats.last_report_at, hp.updated_at)
      )
    end as last_health_update
  from users u
  left join lateral (
    select *
    from fiteatsy_clients c
    where c.account_user_id = u.id
    order by
      case
        when c.deleted_at is null and lower(coalesce(c.status, '')) = 'active' then 0
        when c.deleted_at is null then 1
        else 2
      end,
      c.updated_at desc
    limit 1
  ) c on true
  left join health_profiles hp
    on hp.client_id = c.id
    and hp.user_id = u.id
    and hp.deleted_at is null
    and lower(coalesce(hp.status, '')) = 'active'
  left join lateral (
    select max(coalesce(s.last_used_at, s.created_at)) as last_session_at
    from auth_sessions s
    where s.user_id = u.id
      and s.revoked_at is null
  ) session_stats on true
  left join lateral (
    select
      count(*)::int as reports_count,
      max(coalesce(hr.updated_at, hr.created_at)) as last_report_at
    from health_reports hr
    where hr.user_id = u.id
      and hr.client_id = c.id
      and hr.deleted_at is null
      and hr.processing_status = any($${PROTECTED_REPORT_STATUSES_PARAMETER}::text[])
  ) report_stats on true
  left join lateral (
    select
      subscriptions.status as subscription_status,
      coalesce(nullif(subscriptions.plan_name_snapshot, ''), plans.name) as subscription_plan_name
    from user_subscriptions subscriptions
    join subscription_plans plans
      on plans.id = subscriptions.plan_id
    where subscriptions.user_id = u.id
      and subscriptions.status = 'ACTIVE'
      and subscriptions.starts_at <= now()
      and subscriptions.expires_at > now()
      and subscriptions.revoked_at is null
    order by subscriptions.expires_at desc, subscriptions.created_at desc
    limit 1
  ) active_subscription on true
  where ${consultantVisibleUserPredicate}
    and c.id is not null
    and c.deleted_at is null
    and lower(coalesce(c.status, '')) = 'active'
`;

const mapRosterRecord = (row: Record<string, unknown>): ConsultantClientListRecord => ({
  clientId: String(row.fiteatsy_client_id),
  name: String(row.name),
  registeredAt: new Date(String(row.registered_at)).toISOString(),
  registrationDate: new Date(String(row.registered_at)).toISOString(),
  status: String(row.client_status),
  accountStatus: String(row.account_status),
  assignment: {
    id: String(row.assignment_id),
    professionalType: String(row.professional_type),
    relationshipType: String(row.relationship_type),
    status: 'active',
    startsAt: toIso(row.starts_at),
    endsAt: toIso(row.ends_at)
  },
  consentStatus: String(row.consent_status) as ConsultantClientListRecord['consentStatus']
});

export const getConsultantClientSyncDiagnostics = async (): Promise<ConsultantClientSyncDiagnostics> => {
  const result = await pool.query(
    `
      select
        count(distinct u.id)::int as total_users_found,
        count(distinct case when c_active.id is not null then u.id end)::int as clients_mapped,
        count(distinct case when c_active.id is null then u.id end)::int as missing_client_mappings,
        count(distinct case when c_any.id is not null and (c_any.deleted_at is not null or lower(coalesce(c_any.status, '')) <> 'active') then u.id end)::int as inactive_client_mappings,
        count(distinct hp.id)::int as active_health_profiles
      from users u
      left join lateral (
        select *
        from fiteatsy_clients c
        where c.account_user_id = u.id
          and c.deleted_at is null
          and lower(coalesce(c.status, '')) = 'active'
        order by c.updated_at desc
        limit 1
      ) c_active on true
      left join lateral (
        select *
        from fiteatsy_clients c
        where c.account_user_id = u.id
        order by
          case
            when c.deleted_at is null and lower(coalesce(c.status, '')) = 'active' then 0
            when c.deleted_at is null then 1
            else 2
          end,
          c.updated_at desc
        limit 1
      ) c_any on true
      left join health_profiles hp
        on hp.user_id = u.id
        and hp.client_id = c_active.id
        and hp.deleted_at is null
        and lower(coalesce(hp.status, '')) = 'active'
      where ${eligibleUserPredicate}
    `,
    [...CLIENT_ACCOUNT_ROLES]
  );
  const row = result.rows[0] ?? {};
  return {
    totalUsersFound: Number(row.total_users_found ?? 0),
    clientsMapped: Number(row.clients_mapped ?? 0),
    missingClientMappings: Number(row.missing_client_mappings ?? 0),
    inactiveClientMappings: Number(row.inactive_client_mappings ?? 0),
    activeHealthProfiles: Number(row.active_health_profiles ?? 0)
  };
};

export const ensureRegisteredClientsForEligibleUsers = async () => {
  const result = await pool.query(
    `
      select u.id
      from users u
      left join lateral (
        select *
        from fiteatsy_clients c
        where c.account_user_id = u.id
        order by
          case
            when c.deleted_at is null and lower(coalesce(c.status, '')) = 'active' then 0
            when c.deleted_at is null then 1
            else 2
          end,
          c.updated_at desc
        limit 1
      ) c on true
      where ${eligibleUserPredicate}
        and exists (
          select 1
          from tenant_memberships membership
          join tenants tenant on tenant.id = membership.tenant_id
          where membership.user_id = u.id
            and membership.status = 'active'
            and tenant.status = 'active'
        )
        and (
          c.id is null
          or c.deleted_at is not null
          or lower(coalesce(c.status, '')) <> 'active'
        )
      order by u.created_at asc
    `,
    [...CLIENT_ACCOUNT_ROLES]
  );

  for (const row of result.rows) {
    await createOrResolveClientForAccount(String(row.id));
  }

  return result.rowCount;
};

export type ConsultantClientDirectoryQuery = {
  query?: string;
  status?: 'all' | 'active' | 'inactive';
  sort?: 'registeredAt' | 'name' | 'lastActiveAt';
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
};

export type ConsultantClientDirectoryResult = {
  clients: ConsultantClientListRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export const listRegisteredConsultantClients = async (
  consultantAccountId: string,
  professionalType = 'CONSULTANT',
  options: ConsultantClientDirectoryQuery = {}
): Promise<ConsultantClientDirectoryResult> => {
  const tenant = await resolveActiveTenantContextForUserId(consultantAccountId);
  if (!tenant) throw new Error('TENANT_CONTEXT_REQUIRED');
  const query = options.query?.trim() ?? '';
  const status = options.status ?? 'all';
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 25));
  const offset = (page - 1) * pageSize;
  const sortColumn = {
    registeredAt: 'u.created_at',
    name: 'lower(u.name)',
    lastActiveAt: 'u.last_login_at'
  }[options.sort ?? 'registeredAt'];
  const order = options.order === 'asc' ? 'asc' : 'desc';
  const directoryClause = `
    and (
      $3::text = ''
      or u.name ilike '%' || $3::text || '%'
      or c.fiteatsy_client_id ilike '%' || $3::text || '%'
    )
    and (
      $4::text = 'all'
      or ($4::text = 'active' and lower(coalesce(u.status, '')) = 'active')
      or ($4::text = 'inactive' and lower(coalesce(u.status, '')) <> 'active')
    )
  `;
  const rosterSelect = `
    select
      c.fiteatsy_client_id,
      c.status as client_status,
      u.name,
      u.status as account_status,
      u.created_at as registered_at,
      assignment.id as assignment_id,
      assignment.professional_type,
      assignment.relationship_type,
      assignment.starts_at,
      assignment.ends_at,
      assignment.tenant_id,
      case
        when current_consent.status = 'GRANTED' then 'GRANTED'
        when current_consent.status = 'REVOKED' then 'REVOKED'
        when current_consent.assignment_id is null and exists (
          select 1 from consultant_access_consents historical_consent
          where historical_consent.assignment_id = assignment.id
            and historical_consent.tenant_id = assignment.tenant_id
            and historical_consent.policy_version <> '${CONSULTANT_ACCESS_POLICY_VERSION}'
        ) then 'EXPIRED'
        else 'HEALTH_ACCESS_REQUIRED'
      end as consent_status
    from consultant_client_assignments assignment
    join users u on u.id = assignment.client_user_id
    join fiteatsy_clients c
      on c.account_user_id = u.id
     and c.deleted_at is null
     and lower(coalesce(c.status, '')) = 'active'
    left join consultant_access_consents current_consent
      on current_consent.assignment_id = assignment.id
     and current_consent.consultant_user_id = assignment.consultant_user_id
     and current_consent.user_id = assignment.client_user_id
     and current_consent.product = assignment.product
     and current_consent.policy_version = '${CONSULTANT_ACCESS_POLICY_VERSION}'
     and current_consent.tenant_id = $5
    where assignment.consultant_user_id = $1
      and assignment.professional_type = $2
      and assignment.product = '${CONSULTANT_ACCESS_PRODUCT}'
      and assignment.status = 'active'
      and (assignment.starts_at is null or assignment.starts_at <= now())
      and (assignment.ends_at is null or assignment.ends_at > now())
      and u.deleted_at is null
      and assignment.tenant_id = $5
      and c.tenant_id = $5
      ${directoryClause}
  `;
  const parameters = [consultantAccountId, professionalType, query, status, tenant.tenantId];
  const countResult = await pool.query(
    `select count(*)::int as total from (${rosterSelect}) directory_clients`,
    parameters
  );
  const result = await pool.query(
    `${rosterSelect}
      order by ${sortColumn} ${order} nulls last, u.id asc
      limit $6 offset $7
    `,
    [...parameters, pageSize, offset]
  );

  await recordTenantResolutionPath(tenant, 'TENANT', 'consultant_client_roster');

  return {
    clients: result.rows.map((row) => mapRosterRecord(row)),
    total: Number(countResult.rows[0]?.total ?? 0),
    page,
    pageSize
  };
};

export const listAssignedConsultantClientContexts = async (
  consultantAccountId: string
): Promise<ConsultantAssignedClientContext[]> => {
  const result = await pool.query(
    `
      select
        c.id as internal_client_id,
        c.fiteatsy_client_id,
        u.id as account_user_id,
        u.name,
        u.email_normalized,
        u.mobile_number_normalized,
        coalesce(cc.assigned_consultant_id, hp.assigned_consultant_id) as assigned_consultant_id
      from users u
      join fiteatsy_clients c
        on c.account_user_id = u.id
        and c.deleted_at is null
        and lower(coalesce(c.status, '')) = 'active'
      left join health_profiles hp
        on hp.client_id = c.id
        and hp.user_id = u.id
        and hp.deleted_at is null
        and lower(coalesce(hp.status, '')) = 'active'
      left join care_cases cc
        on cc.client_id = c.id
        and cc.user_id = u.id
        and cc.deleted_at is null
        and lower(coalesce(cc.status, '')) = 'active'
      where ${consultantVisibleUserPredicate}
        and exists (
          select 1 from consultant_client_assignments cap003
          where cap003.client_user_id = u.id
            and cap003.consultant_user_id = $${CLIENT_ACCOUNT_ROLES.length + 1}
            and cap003.product = 'FITEATSY'
            and cap003.professional_type = 'CONSULTANT'
            and ${consultantAssignmentSqlPredicate('cap003')}
        )
      order by u.name asc, u.created_at desc
    `,
    [...CLIENT_ACCOUNT_ROLES, consultantAccountId]
  );

  return result.rows.map((row) => ({
    accountId: String(row.account_user_id),
    internalClientId: String(row.internal_client_id),
    publicClientId: String(row.fiteatsy_client_id),
    name: String(row.name),
    email: row.email_normalized == null ? null : String(row.email_normalized),
    mobileNumberMasked: maskMobileNumber(row.mobile_number_normalized),
    assignedConsultantId: row.assigned_consultant_id == null ? null : String(row.assigned_consultant_id)
  }));
};

export const getRegisteredConsultantClientProfile = async (
  publicClientId: string
): Promise<ConsultantClientProfileRecord | null> => {
  const context = await getRegisteredConsultantClientProfileContext(publicClientId);
  return context?.profile ?? null;
};

export const getRegisteredConsultantClientAccessContext = async (
  publicClientId: string,
  consultantAccountId?: string,
  professionalType = 'CONSULTANT',
): Promise<{ accountId: string; internalClientId: string } | null> => {
  const values: unknown[] = [publicClientId, ...AUTHENTICATED_USER_EXCLUSION_ROLES];
  const assignment = consultantAccountId
      ? `and exists (
        select 1 from consultant_client_assignments assignment
        where assignment.client_user_id = u.id
          and assignment.consultant_user_id = $${values.push(consultantAccountId)}
          and assignment.professional_type = $${values.push(professionalType)}
          and ${consultantAssignmentSqlPredicate('assignment')}
      )`
    : '';
  const exclusionPlaceholders = AUTHENTICATED_USER_EXCLUSION_ROLES.map((_, index) => `$${index + 2}`).join(', ');
  const result = await pool.query(
    `select u.id as account_user_id, c.id as internal_client_id
       from fiteatsy_clients c
       join users u on u.id = c.account_user_id
      where c.fiteatsy_client_id = $1
        and c.deleted_at is null
        and lower(coalesce(c.status, '')) = 'active'
        and u.deleted_at is null
        and lower(coalesce(u.status, '')) = 'active'
        and (
          lower(coalesce(u.role, 'user')) not in (${exclusionPlaceholders})
          or exists (
            select 1 from consultant_client_assignments visible_assignment
            where visible_assignment.client_user_id = u.id
              and visible_assignment.product = 'FITEATSY'
              and visible_assignment.professional_type = 'CONSULTANT'
              and visible_assignment.status = 'active'
          )
        )
        ${assignment}
      limit 1`,
    values,
  );
  const row = result.rows[0];
  return row ? { accountId: String(row.account_user_id), internalClientId: String(row.internal_client_id) } : null;
};

export const getRegisteredConsultantClientProfileContext = async (
  publicClientId: string,
  consultantAccountId?: string,
  professionalType = 'CONSULTANT'
): Promise<ConsultantClientProfileContext | null> => {
  const assignmentClause = consultantAccountId
    ? `
        and (
          exists (
            select 1 from consultant_client_assignments cap003
            where cap003.client_user_id = u.id
              and cap003.consultant_user_id = $${PROTECTED_CONSULTANT_PARAMETER}
              and cap003.professional_type = $${PROTECTED_PROFESSIONAL_TYPE_PARAMETER}
              and ${consultantAssignmentSqlPredicate('cap003')}
          )
        )
      `
    : '';
  const result = await pool.query(
    `${protectedClientSelect}
      and c.fiteatsy_client_id = $${PROTECTED_CLIENT_IDENTIFIER_PARAMETER}
      ${assignmentClause}
      order by hp.updated_at desc nulls last
      limit 1
    `,
    consultantAccountId
      ? [...CLIENT_ACCOUNT_ROLES, PUBLISHED_REPORT_STATUSES, publicClientId, consultantAccountId, professionalType]
      : [...CLIENT_ACCOUNT_ROLES, PUBLISHED_REPORT_STATUSES, publicClientId]
  );

  const row = result.rows[0];
  if (!row) return null;

  const profile: ConsultantClientProfileRecord = {
    client: {
      id: String(row.fiteatsy_client_id),
      name: String(row.name),
      email: row.email_normalized == null ? null : String(row.email_normalized),
      mobile: row.mobile_number_normalized == null ? null : String(row.mobile_number_normalized),
      mobileNumberMasked: maskMobileNumber(row.mobile_number_normalized),
      registrationDate: new Date(String(row.registered_at)).toISOString(),
      status: String(row.client_status),
      accountStatus: String(row.account_status),
      dob: toIso(row.date_of_birth_iso),
      age: toNumberOrNull(row.age),
      gender: row.gender == null ? null : String(row.gender)
    },
    onboarding: mapOnboardingProjection(row),
    healthProfile: {
      biomarkerStatus: null,
      reportsCount: Number(row.reports_count ?? 0),
      lastHealthUpdate: toIso(row.last_health_update),
      profileCompleted: profileCompleted(row)
    }
  };

  return {
    accountId: String(row.account_user_id),
    internalClientId: String(row.internal_client_id),
    profile,
    calculationInput: {
      age: toNumberOrNull(row.age),
      gender: row.gender == null ? null : String(row.gender),
      heightCm: toNumberOrNull(row.height_cm),
      weightKg: toNumberOrNull(row.current_weight_kg),
      waistCm: toNumberOrNull(row.waist_cm),
      hipCm: toNumberOrNull(row.hip_cm),
      neckCm: toNumberOrNull(row.neck_cm),
      activityLevel: row.activity_level == null ? null : String(row.activity_level)
    }
  };
};

export const getRegisteredClientProfileContextByAccountId = async (
  accountId: string
): Promise<ConsultantClientProfileContext | null> => {
  const result = await pool.query(
    `${protectedClientSelect}
      and u.id = $${PROTECTED_CLIENT_IDENTIFIER_PARAMETER}
      order by hp.updated_at desc nulls last
      limit 1
    `,
    [...CLIENT_ACCOUNT_ROLES, PUBLISHED_REPORT_STATUSES, accountId]
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    accountId: String(row.account_user_id),
    internalClientId: String(row.internal_client_id),
    profile: {
      client: {
        id: String(row.fiteatsy_client_id), name: String(row.name),
        email: row.email_normalized == null ? null : String(row.email_normalized),
        mobile: null, mobileNumberMasked: maskMobileNumber(row.mobile_number_normalized),
        registrationDate: new Date(String(row.registered_at)).toISOString(), status: String(row.client_status),
        accountStatus: String(row.account_status), dob: toIso(row.date_of_birth_iso), age: toNumberOrNull(row.age),
        gender: row.gender == null ? null : String(row.gender)
      },
      onboarding: mapOnboardingProjection(row),
      healthProfile: { biomarkerStatus: null, reportsCount: Number(row.reports_count ?? 0), lastHealthUpdate: toIso(row.last_health_update), profileCompleted: profileCompleted(row) }
    },
    calculationInput: {
      age: toNumberOrNull(row.age), gender: row.gender == null ? null : String(row.gender),
      heightCm: toNumberOrNull(row.height_cm), weightKg: toNumberOrNull(row.current_weight_kg),
      waistCm: toNumberOrNull(row.waist_cm), hipCm: toNumberOrNull(row.hip_cm), neckCm: toNumberOrNull(row.neck_cm),
      activityLevel: row.activity_level == null ? null : String(row.activity_level)
    }
  };
};

export const listValidatedBiomarkerSummaryForClient = async (
  internalClientId: string,
  accountId: string
): Promise<ConsultantBiomarkerSummary[]> => {
  const result = await pool.query(
    `
      with ranked as (
        select
          bo.*,
          b.canonical_name,
          hr.report_date,
          hr.lab_name,
          hr.original_filename,
          row_number() over (
            partition by bo.biomarker_id
            order by bo.test_date desc, bo.created_at desc
          ) as observation_rank
        from biomarker_observations bo
        join biomarkers b on b.id = bo.biomarker_id
        left join health_reports hr on hr.id = bo.source_report_id
        where bo.client_id = $1
          and bo.user_id = $2
          and bo.validation_status = 'validated'
          and (bo.source_report_id is null or (hr.deleted_at is null and hr.processing_status <> 'DELETED'))
      )
      select
        latest.biomarker_id,
        latest.canonical_name,
        latest.original_parameter_name,
        latest.source_report_id,
        latest.value,
        latest.unit,
        latest.validation_status,
        latest.reference_range,
        latest.confidence,
        latest.test_date,
        latest.created_at,
        latest.report_date,
        latest.lab_name,
        latest.original_filename,
        previous.value as previous_value,
        previous.unit as previous_unit,
        previous.reference_range as previous_reference_range,
        previous.validation_status as previous_validation_status,
        previous.source_report_id as previous_source_report_id,
        previous.test_date as previous_test_date,
        coalesce((
          select jsonb_agg(jsonb_build_object(
            'observationId', history.id,
            'value', history.value,
            'unit', history.unit,
            'referenceRange', history.reference_range,
            'validationStatus', upper(history.validation_status),
            'testDate', history.test_date,
            'rawMarkerName', history.original_parameter_name,
            'sourceReportId', history.source_report_id,
            'reportDate', history.report_date,
            'labName', history.lab_name,
            'fileName', history.original_filename,
            'createdAtISO', history.created_at
          ) order by history.test_date desc, history.created_at desc)
          from ranked history
          where history.biomarker_id = latest.biomarker_id
        ), '[]'::jsonb) as history
      from ranked latest
      left join ranked previous
        on previous.biomarker_id = latest.biomarker_id
        and previous.observation_rank = 2
      where latest.observation_rank = 1
      order by latest.test_date desc, latest.canonical_name asc
    `,
    [internalClientId, accountId]
  );

  return result.rows.map((row) => {
    const value = Number(row.value);
    const previousValue = row.previous_value == null ? null : Number(row.previous_value);
    const validationStatus = String(row.validation_status).toUpperCase();
    const referenceRange = row.reference_range == null ? null : String(row.reference_range);
    const unit = String(row.unit);
    const clinicalStatus = deriveBiomarkerClinicalStatus({ value, unit, referenceRange, validationStatus });
    const previousUnit = row.previous_unit == null ? null : String(row.previous_unit);
    const previousReferenceRange = row.previous_reference_range == null ? null : String(row.previous_reference_range);
    const previousClinicalStatus = previousValue == null || previousUnit == null
      ? null
      : deriveBiomarkerClinicalStatus({
          value: previousValue,
          unit: previousUnit,
          referenceRange: previousReferenceRange,
          validationStatus: String(row.previous_validation_status ?? '')
        });
    const toSource = (source: {
      sourceReportId: unknown;
      reportDate: unknown;
      labName: unknown;
      fileName: unknown;
    }): ConsultantBiomarkerSource => ({
      type: source.sourceReportId == null ? 'manual_entry' : 'lab_report',
      label: source.sourceReportId == null ? 'Manual Entry' : 'Lab Report',
      reportId: source.sourceReportId == null ? null : String(source.sourceReportId),
      reportDate: source.reportDate == null ? null : toCanonicalDateOnly(source.reportDate),
      labName: source.labName == null ? null : String(source.labName),
      fileName: source.fileName == null ? null : String(source.fileName)
    });
    const history = (Array.isArray(row.history) ? row.history : []).map((item: Record<string, unknown>) => {
      const historyValue = Number(item.value);
      const historyUnit = String(item.unit);
      const historyReferenceRange = item.referenceRange == null ? null : String(item.referenceRange);
      const historyValidationStatus = String(item.validationStatus);
      return {
        observationId: String(item.observationId),
        value: historyValue,
        unit: historyUnit,
        referenceRange: historyReferenceRange,
        validationStatus: historyValidationStatus,
        clinicalStatus: deriveBiomarkerClinicalStatus({
          value: historyValue,
          unit: historyUnit,
          referenceRange: historyReferenceRange,
          validationStatus: historyValidationStatus
        }),
        testDate: toCanonicalDateOnly(item.testDate),
        rawMarkerName: item.rawMarkerName == null ? null : String(item.rawMarkerName),
        source: toSource({
          sourceReportId: item.sourceReportId,
          reportDate: item.reportDate,
          labName: item.labName,
          fileName: item.fileName
        }),
        createdAtISO: new Date(String(item.createdAtISO)).toISOString()
      } satisfies ConsultantBiomarkerHistoryItem;
    });
    return {
      biomarkerId: String(row.biomarker_id),
      name: String(row.canonical_name),
      canonicalMarkerName: String(row.canonical_name),
      rawMarkerName: row.original_parameter_name == null ? null : String(row.original_parameter_name),
      sourceReportId: row.source_report_id == null ? null : String(row.source_report_id),
      value,
      unit,
      validationStatus,
      clinicalStatus,
      referenceRange,
      confidence: Number(row.confidence),
      testDate: toCanonicalDateOnly(row.test_date),
      comparisonStatus: compareBiomarkerObservations(
        { value, unit, referenceRange, clinicalStatus },
        previousValue == null || previousUnit == null || previousClinicalStatus == null
          ? null
          : { value: previousValue, unit: previousUnit, referenceRange: previousReferenceRange, clinicalStatus: previousClinicalStatus }
      ),
      previousValue,
      previousUnit,
      previousReferenceRange,
      previousClinicalStatus,
      previousSourceReportId: row.previous_source_report_id == null ? null : String(row.previous_source_report_id),
      previousTestDate: row.previous_test_date == null ? null : toCanonicalDateOnly(row.previous_test_date),
      source: toSource({
        sourceReportId: row.source_report_id,
        reportDate: row.report_date,
        labName: row.lab_name,
        fileName: row.original_filename
      }),
      createdAtISO: new Date(String(row.created_at)).toISOString(),
      history
    };
  });
};

export const listConsultantReportSummariesForClient = async (
  internalClientId: string,
  accountId: string,
  limit = 12
): Promise<ConsultantReportSummary[]> => {
  const result = await pool.query(
    `
      select
        hr.id,
        hr.report_type,
        hr.original_filename,
        hr.processing_status,
        hr.report_date,
        hr.lab_name,
        hr.file_size,
        hr.created_at,
        hr.updated_at,
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'biomarkerId', bo.biomarker_id,
              'canonicalMarkerName', b.canonical_name,
              'rawMarkerName', bo.original_parameter_name,
              'sourceReportId', bo.source_report_id,
              'value', bo.value,
              'unit', bo.unit,
              'validationStatus', upper(bo.validation_status),
              'referenceRange', bo.reference_range,
              'confidence', bo.confidence,
              'testDate', bo.test_date
            ) order by b.canonical_name asc
          ) filter (where bo.id is not null),
          '[]'::jsonb
        ) as biomarkers
      from health_reports hr
      left join biomarker_observations bo
        on bo.source_report_id = hr.id
        and bo.client_id = hr.client_id
        and bo.user_id = hr.user_id
        and bo.validation_status = 'validated'
      left join biomarkers b on b.id = bo.biomarker_id
      where hr.client_id = $1
        and hr.user_id = $2
        and hr.deleted_at is null
      group by hr.id
      order by hr.updated_at desc, hr.created_at desc
      limit $3
    `,
    [internalClientId, accountId, limit]
  );

  return result.rows.map((row) => ({
    id: String(row.id),
    reportType: String(row.report_type),
    originalFilename: String(row.original_filename),
    processingStatus: String(row.processing_status),
    reportDate: row.report_date == null ? null : String(row.report_date),
    labName: row.lab_name == null ? null : String(row.lab_name),
    fileSize: Number(row.file_size),
    uploadedAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    biomarkers: (Array.isArray(row.biomarkers) ? row.biomarkers : []).map((marker: Record<string, unknown>) => {
      const value = Number(marker.value);
      const unit = String(marker.unit);
      const referenceRange = marker.referenceRange == null ? null : String(marker.referenceRange);
      const validationStatus = String(marker.validationStatus);
      return {
        biomarkerId: String(marker.biomarkerId),
        canonicalMarkerName: String(marker.canonicalMarkerName),
        rawMarkerName: marker.rawMarkerName == null ? null : String(marker.rawMarkerName),
        sourceReportId: String(marker.sourceReportId),
        value,
        unit,
        validationStatus,
        clinicalStatus: deriveBiomarkerClinicalStatus({ value, unit, referenceRange, validationStatus }),
        referenceRange,
        confidence: Number(marker.confidence),
        testDate: toCanonicalDateOnly(marker.testDate)
      };
    })
  }));
};

export const getConsultantWearableSummaryForClient = async (
  internalClientId: string,
  accountId: string
): Promise<ConsultantWearableSummary> => {
  const summaryResult = await pool.query(
    `
      select
        count(*)::int as records_count,
        max(measured_at) as last_synced_at,
        array_remove(array_agg(distinct source_provider), null) as data_sources
      from health_observations
      where client_id = $1
        and user_id = $2
        and deleted_at is null
        and quality_status in ('accepted', 'estimated')
        and (
          not exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
            and wc.provider=case when source_provider in ('apple_health','apple-health') then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
          or exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
            and wc.status='ACTIVE' and wc.provider=case when source_provider in ('apple_health','apple-health') then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
        )
    `,
    [internalClientId, accountId]
  );
  const [metricResult, calculatedResult] = await Promise.all([pool.query(
    `
      with ranked as (
        select
          metric_type,
          value,
          unit,
          measured_at,
          source_provider,
          count(*) over (partition by metric_type)::int as accepted_records,
          row_number() over (partition by metric_type order by measured_at desc, created_at desc) as metric_rank
        from health_observations
        where client_id = $1
          and user_id = $2
          and deleted_at is null
          and quality_status in ('accepted', 'estimated')
          and (
            not exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
              and wc.provider=case when source_provider in ('apple_health','apple-health') then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
            or exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
              and wc.status='ACTIVE' and wc.provider=case when source_provider in ('apple_health','apple-health') then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
          )
      )
      select *
      from ranked
      where metric_rank = 1
      order by measured_at desc
    `,
    [internalClientId, accountId]
  ), pool.query(
    `with ranked as (
      select metric_type,value,unit,health_day,calculated_at,source_provider,methodology_version,result_revision,availability_status,
        row_number() over (partition by metric_type order by calculated_at desc,result_revision desc) as metric_rank,
        count(*) over ()::int as result_count
      from calculated_health_results
      where client_id=$1 and user_id=$2 and availability_status='AVAILABLE'
        and (
          not exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
            and wc.provider=case when source_provider='apple_health' then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
          or exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
            and wc.status='ACTIVE' and wc.provider=case when source_provider='apple_health' then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
        )
    ) select * from ranked where metric_rank=1 order by calculated_at desc`,
    [internalClientId, accountId]
  )]);
  const summary = summaryResult.rows[0] ?? {};
  const calculatedRows = calculatedResult.rows;
  const dataSources = [...new Set([
    ...(Array.isArray(summary.data_sources) ? summary.data_sources.map((item: unknown) => String(item)) : []),
    ...calculatedRows.map((row) => String(row.source_provider))
  ])];
  const rawMetrics: ConsultantWearableMetricSummary[] = metricResult.rows.map((row) => ({
    metricType: String(row.metric_type),
    latestValue: Number(row.value),
    unit: String(row.unit),
    measuredAt: new Date(String(row.measured_at)).toISOString(),
    sourceProvider: String(row.source_provider),
    acceptedRecords: Number(row.accepted_records ?? 0)
  }));
  const latestByMetric = new Map(rawMetrics.map((row) => [row.metricType, row]));
  for (const row of calculatedRows) {
    const metricType = String(row.metric_type);
    const calculatedAt = new Date(String(row.calculated_at)).toISOString();
    const current = latestByMetric.get(metricType);
    const calculatedDay = String(row.health_day).slice(0, 10);
    const currentDay = current?.measuredAt.slice(0, 10);
    if (current && currentDay && currentDay > calculatedDay) continue;
    latestByMetric.set(metricType, {
      metricType,
      latestValue: Number(row.value),
      unit: String(row.unit),
      measuredAt: `${String(row.health_day).slice(0, 10)}T23:59:59.000Z`,
      sourceProvider: String(row.source_provider),
      acceptedRecords: current?.acceptedRecords ?? 0,
      calculatedResult: {
        healthDay: String(row.health_day).slice(0, 10),
        methodologyVersion: String(row.methodology_version),
        resultRevision: Number(row.result_revision),
        availabilityStatus: String(row.availability_status)
      }
    });
  }
  const resultCount = Number(calculatedRows[0]?.result_count ?? 0);
  const resultLastCalculatedAt = calculatedRows.map((row) => new Date(String(row.calculated_at)).toISOString()).sort().at(-1) ?? null;

  return {
    connected: Number(summary.records_count ?? 0) > 0 || resultCount > 0,
    lastSyncedAt: [toIso(summary.last_synced_at), resultLastCalculatedAt].filter((item): item is string => item != null).sort().at(-1) ?? null,
    dataSources,
    recordsCount: Number(summary.records_count ?? 0),
    calculatedResultsCount: resultCount,
    latestMetrics: [...latestByMetric.values()].sort((left, right) => right.measuredAt.localeCompare(left.measuredAt))
  };
};

export const listConsultantTimelineForClient = async (
  internalClientId: string,
  accountId: string,
  limit = 20
): Promise<ConsultantTimelineEvent[]> => {
  const result = await pool.query(
    `
      select *
      from (
        select
          'registration' as type,
          'Client registered' as title,
          coalesce(u.name, 'Client') || ' joined Fiteatsy.' as detail,
          u.created_at as timestamp,
          'account' as source
        from users u
        where u.id = $2

        union all

        select
          'profile_updated' as type,
          'Health profile updated' as title,
          'Profile and onboarding information changed.' as detail,
          hp.updated_at as timestamp,
          'profile' as source
        from health_profiles hp
        where hp.client_id = $1
          and hp.user_id = $2
          and hp.deleted_at is null

        union all

        select
          'report_uploaded' as type,
          'Report uploaded' as title,
          hr.original_filename || ' is ' || lower(hr.processing_status) || '.' as detail,
          coalesce(hr.updated_at, hr.created_at) as timestamp,
          'report' as source
        from health_reports hr
        where hr.client_id = $1
          and hr.user_id = $2
          and hr.deleted_at is null

        union all

        select
          'biomarker_validated' as type,
          'Biomarker validated' as title,
          b.canonical_name || ' captured at ' || bo.value::text || ' ' || bo.unit || '.' as detail,
          bo.created_at as timestamp,
          'biomarker' as source
        from biomarker_observations bo
        join biomarkers b on b.id = bo.biomarker_id
        where bo.client_id = $1
          and bo.user_id = $2
          and bo.validation_status = 'validated'

        union all

        select
          'wearable_synced' as type,
          'Health data synced' as title,
          ho.metric_type || ' updated from ' || ho.source_provider || '.' as detail,
          ho.measured_at as timestamp,
          'wearable' as source
        from health_observations ho
        where ho.client_id = $1
          and ho.user_id = $2
          and ho.quality_status in ('accepted', 'estimated')

        union all

        select
          'wearable_calculated' as type,
          'Daily health result calculated' as title,
          chr.metric_type || ' calculated result updated for ' || chr.health_day::text || '.' as detail,
          chr.calculated_at as timestamp,
          'wearable' as source
        from calculated_health_results chr
        where chr.client_id=$1
          and chr.user_id=$2
          and chr.availability_status='AVAILABLE'
          and (
            not exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
              and wc.provider=case when chr.source_provider='apple_health' then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
            or exists (select 1 from wearable_consents wc where wc.client_id=$1 and wc.account_id=$2
              and wc.status='ACTIVE' and wc.provider=case when chr.source_provider='apple_health' then 'APPLE_HEALTH' else 'HEALTH_CONNECT' end)
          )
      ) events
      order by timestamp desc
      limit $3
    `,
    [internalClientId, accountId, limit]
  );

  return result.rows.map((row) => ({
    type: String(row.type),
    title: String(row.title),
    detail: String(row.detail),
    timestamp: new Date(String(row.timestamp)).toISOString(),
    source: String(row.source) as ConsultantTimelineEvent['source']
  }));
};
