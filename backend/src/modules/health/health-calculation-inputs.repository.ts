import type { ClientOwnershipContext } from '../platform/platform.types.js';
import { listHealthObservationsForCalculation, type HealthObservationRecord } from './health-observations.repository.js';
import { listCalculatedHealthResults } from './calculated-health-results.repository.js';

const healthDayFor = (observation: HealthObservationRecord) =>
  typeof observation.sourceMetadata?.healthDay === 'string'
    ? observation.sourceMetadata.healthDay
    : observation.measuredAtISO.slice(0, 10);

export const calculatedHealthResultAsCalculationInput = (result: Awaited<ReturnType<typeof listCalculatedHealthResults>>[number]): HealthObservationRecord | null => {
  if (result.availabilityStatus !== 'AVAILABLE' || result.value == null) return null;
  return {
  id: `calculated-result:${result.id}`,
  userId: result.userId,
  clientId: result.clientId,
  metricType: result.metricType,
  value: result.value,
  unit: result.unit,
    measuredAtISO: result.calculatedAtISO,
  sourceProvider: 'calculated_result',
  sourceRecordId: null,
  syncKey: `calculated-result:${result.id}`,
  qualityStatus: 'accepted',
  createdAtISO: result.createdAtISO,
    sourceMetadata: {
      calculationInput: 'CALCULATED_HEALTH_RESULT_V1',
      healthDay: result.healthDay,
    methodologyVersion: result.methodologyVersion,
    aggregationMethod: result.aggregationMethod,
    aggregateVersion: result.aggregateVersion,
    resultRevision: result.resultRevision,
    sourceProvider: result.sourceProvider,
    aggregateSource: result.provenance.aggregateSource ?? null
  },
  // A calculated session aggregate is already a final daily duration. Do not
  // manufacture a full-day interval, which would make SESSION_AGGREGATE
  // recompute 1,440 minutes instead of the persisted derived value.
  startAtISO: result.aggregationMethod === 'SESSION_AGGREGATE' ? null : `${result.periodStartDay}T00:00:00.000Z`,
  endAtISO: result.aggregationMethod === 'SESSION_AGGREGATE' ? null : `${result.periodEndDay}T23:59:59.000Z`,
  timezoneOffsetMinutes: 0,
  providerUpdatedAtISO: result.calculatedAtISO,
  providerVersion: String(result.resultRevision),
  deletedAtISO: null
  };
};

/**
 * Updated clients contribute only calculated daily results. Legacy raw records
 * remain valid inputs until their separate retirement plan is approved. A
 * calculated result wins for its logical health-day/metric so mixed-version
 * clients cannot double-count the same daily value.
 */
export const listHealthCalculationInputs = async (
  owner: ClientOwnershipContext,
  window?: { fromISO: string; throughISO: string }
) => {
  const [raw, calculated] = await Promise.all([
    listHealthObservationsForCalculation(owner, window),
    listCalculatedHealthResults(owner, {
      fromDay: window?.fromISO?.slice(0, 10),
      throughDay: window?.throughISO?.slice(0, 10)
    })
  ]);
  const resultKeys = new Set(calculated.map((result) => `${result.healthDay}|${result.metricType}`));
  const retainedRaw = raw.filter((observation) => !resultKeys.has(`${healthDayFor(observation)}|${observation.metricType}`));
  return [...retainedRaw, ...calculated
    .map(calculatedHealthResultAsCalculationInput)
    .filter((result): result is HealthObservationRecord => result != null)];
};
