import crypto from 'node:crypto';
import { pool } from '../../db/pool.js';
import type { ClientOwnershipContext } from '../platform/platform.types.js';
import { resolveTrustedTenantForClientWrite } from '../tenancy/tenant-write-authority.js';

export type CalculatedHealthResultAvailability = 'AVAILABLE' | 'UNAVAILABLE';

export type CalculatedHealthResultInput = {
  metricType: string;
  healthDay: string;
  periodStartDay: string;
  periodEndDay: string;
  value: number | null;
  unit: string;
  aggregationMethod: string;
  methodologyVersion: string;
  aggregateVersion: string;
  availabilityStatus: CalculatedHealthResultAvailability;
  inputCoverage: Record<string, unknown>;
  provenance: Record<string, unknown>;
  sourceProvider: string | null;
  resultRevision: number;
  calculatedAtISO: string;
  idempotencyKey: string;
};

export type CalculatedHealthResultRecord = CalculatedHealthResultInput & {
  id: string;
  userId: string;
  clientId: string;
  tenantId: string | null;
  createdAtISO: string;
  updatedAtISO: string;
};

type ExistingResult = {
  id: string; result_revision: number; idempotency_key: string; calculated_at: string;
  metric_type?: string; health_day?: string | Date; period_start_day?: string | Date; period_end_day?: string | Date;
  value?: number | string | null; unit?: string; aggregation_method?: string; methodology_version?: string;
  aggregate_version?: string; availability_status?: string; input_coverage?: unknown; provenance?: unknown;
  source_provider?: string | null;
};

const dateOnly = (value: unknown) => new Date(String(value)).toISOString().slice(0, 10);
const objectValue = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

const rowToRecord = (row: Record<string, unknown>): CalculatedHealthResultRecord => ({
  id: String(row.id),
  userId: String(row.user_id),
  clientId: String(row.client_id),
  tenantId: row.tenant_id == null ? null : String(row.tenant_id),
  metricType: String(row.metric_type),
  healthDay: dateOnly(row.health_day),
  periodStartDay: dateOnly(row.period_start_day),
  periodEndDay: dateOnly(row.period_end_day),
  value: row.value == null ? null : Number(row.value),
  unit: String(row.unit),
  aggregationMethod: String(row.aggregation_method),
  methodologyVersion: String(row.methodology_version),
  aggregateVersion: String(row.aggregate_version),
  availabilityStatus: String(row.availability_status) as CalculatedHealthResultAvailability,
  inputCoverage: objectValue(row.input_coverage),
  provenance: objectValue(row.provenance),
  sourceProvider: row.source_provider == null ? null : String(row.source_provider),
  resultRevision: Number(row.result_revision),
  calculatedAtISO: new Date(String(row.calculated_at)).toISOString(),
  idempotencyKey: String(row.idempotency_key),
  createdAtISO: new Date(String(row.created_at)).toISOString(),
  updatedAtISO: new Date(String(row.updated_at)).toISOString()
});

const sameOrOlder = (incoming: CalculatedHealthResultInput, existing: ExistingResult) => {
  const incomingAt = Date.parse(incoming.calculatedAtISO);
  const existingAt = Date.parse(String(existing.calculated_at));
  return incomingAt < existingAt || (incomingAt === existingAt
    && incoming.resultRevision <= Number(existing.result_revision));
};

const sameResultContent = (incoming: CalculatedHealthResultInput, existing: ExistingResult) =>
  existing.metric_type === incoming.metricType
  && dateOnly(existing.health_day) === incoming.healthDay
  && dateOnly(existing.period_start_day) === incoming.periodStartDay
  && dateOnly(existing.period_end_day) === incoming.periodEndDay
  && (existing.value == null ? null : Number(existing.value)) === incoming.value
  && existing.unit === incoming.unit
  && existing.aggregation_method === incoming.aggregationMethod
  && existing.methodology_version === incoming.methodologyVersion
  && existing.aggregate_version === incoming.aggregateVersion
  && existing.availability_status === incoming.availabilityStatus
  && stableJson(objectValue(existing.input_coverage)) === stableJson(incoming.inputCoverage)
  && stableJson(objectValue(existing.provenance)) === stableJson(incoming.provenance)
  && (existing.source_provider ?? null) === (incoming.sourceProvider ?? null)
  && Number(existing.result_revision) === incoming.resultRevision
  && Date.parse(String(existing.calculated_at)) === Date.parse(incoming.calculatedAtISO);

export const upsertCalculatedHealthResults = async (
  owner: ClientOwnershipContext,
  inputs: CalculatedHealthResultInput[]
) => {
  const tenantId = await resolveTrustedTenantForClientWrite(owner, 'calculated_health_result_ingest');
  const accepted: CalculatedHealthResultRecord[] = [];
  const duplicate: Array<{ metricType: string; healthDay: string; resultRevision: number }> = [];
  const updated: CalculatedHealthResultRecord[] = [];
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`calculated-health-results:${owner.clientId}`]);
    for (const input of inputs) {
      const sameKeyResult = await client.query<ExistingResult>(
        `select * from calculated_health_results where client_id=$1 and idempotency_key=$2 for update`,
        [owner.clientId, input.idempotencyKey]
      );
      if (sameKeyResult.rows[0]) {
        if (!sameResultContent(input, sameKeyResult.rows[0])) throw new Error('CALCULATED_RESULT_IDEMPOTENCY_CONFLICT');
        duplicate.push({ metricType: input.metricType, healthDay: input.healthDay, resultRevision: input.resultRevision });
        continue;
      }
      const existingResult = await client.query<ExistingResult>(
        `select id,result_revision,idempotency_key,calculated_at from calculated_health_results
          where client_id=$1 and health_day=$2::date and metric_type=$3 and methodology_version=$4 for update`,
        [owner.clientId, input.healthDay, input.metricType, input.methodologyVersion]
      );
      const existing = existingResult.rows[0];
      if (existing && sameOrOlder(input, existing)) {
        duplicate.push({ metricType: input.metricType, healthDay: input.healthDay, resultRevision: input.resultRevision });
        continue;
      }
      const result = await client.query(
        `insert into calculated_health_results(
          id,user_id,client_id,tenant_id,metric_type,health_day,period_start_day,period_end_day,value,unit,
          aggregation_method,methodology_version,aggregate_version,availability_status,input_coverage,provenance,
          source_provider,result_revision,calculated_at,idempotency_key
        ) values($1,$2,$3,$4::uuid,$5,$6::date,$7::date,$8::date,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17,$18,$19,$20)
        on conflict(client_id,health_day,metric_type,methodology_version) do update set
          period_start_day=excluded.period_start_day,period_end_day=excluded.period_end_day,value=excluded.value,
          unit=excluded.unit,aggregation_method=excluded.aggregation_method,aggregate_version=excluded.aggregate_version,
          availability_status=excluded.availability_status,input_coverage=excluded.input_coverage,provenance=excluded.provenance,
          source_provider=excluded.source_provider,result_revision=excluded.result_revision,calculated_at=excluded.calculated_at,
          idempotency_key=excluded.idempotency_key,updated_at=now()
        where excluded.calculated_at > calculated_health_results.calculated_at
          or (excluded.calculated_at=calculated_health_results.calculated_at and excluded.result_revision>calculated_health_results.result_revision)
        returning *`,
        [existing?.id ?? `hresult_${crypto.randomUUID()}`, owner.accountId, owner.clientId, tenantId, input.metricType,
          input.healthDay, input.periodStartDay, input.periodEndDay, input.value, input.unit, input.aggregationMethod,
          input.methodologyVersion, input.aggregateVersion, input.availabilityStatus, JSON.stringify(input.inputCoverage),
          JSON.stringify(input.provenance), input.sourceProvider, input.resultRevision, input.calculatedAtISO, input.idempotencyKey]
      );
      const row = result.rows[0];
      if (!row) {
        duplicate.push({ metricType: input.metricType, healthDay: input.healthDay, resultRevision: input.resultRevision });
        continue;
      }
      const record = rowToRecord(row);
      if (existing) updated.push(record); else accepted.push(record);
    }
    await client.query('commit');
    return { accepted, updated, duplicate };
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
};

export const listCalculatedHealthResults = async (
  owner: ClientOwnershipContext,
  window?: { fromDay?: string; throughDay?: string; availableOnly?: boolean }
) => {
  const result = await pool.query(
    `select * from calculated_health_results
      where user_id=$1 and client_id=$2
        and ($3::date is null or health_day >= $3::date)
        and ($4::date is null or health_day < $4::date)
        and ($5::boolean=false or availability_status='AVAILABLE')
      order by health_day desc,metric_type asc,result_revision desc`,
    [owner.accountId, owner.clientId, window?.fromDay ?? null, window?.throughDay ?? null, window?.availableOnly === true]
  );
  return result.rows.map(rowToRecord);
};

export const getCalculatedHealthResultSummary = async (owner: ClientOwnershipContext) => {
  const result = await pool.query(
    `select source_provider,count(*)::int as result_count,max(calculated_at) as last_calculated_at,max(health_day) as latest_health_day
       from calculated_health_results
      where user_id=$1 and client_id=$2 and availability_status='AVAILABLE'
      group by source_provider`,
    [owner.accountId, owner.clientId]
  );
  return result.rows.map((row) => ({
    sourceProvider: row.source_provider == null ? null : String(row.source_provider),
    resultCount: Number(row.result_count),
    lastCalculatedAtISO: row.last_calculated_at == null ? null : new Date(String(row.last_calculated_at)).toISOString(),
    latestHealthDay: row.latest_health_day == null ? null : dateOnly(row.latest_health_day)
  }));
};
