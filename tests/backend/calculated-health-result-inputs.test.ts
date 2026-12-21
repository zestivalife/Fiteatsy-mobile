import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateDaily } from '../../backend/src/modules/intelligence/health-aggregation-v1.js';
import { calculatedHealthResultAsCalculationInput } from '../../backend/src/modules/health/health-calculation-inputs.repository.js';
import { canonicalHealthDay } from '@fiteatsy/health-intelligence';

const result = (metricType: string, value: number, unit: string, aggregationMethod: string) => ({
  id: `result-${metricType}`,
  userId: 'account-calculated-result-fixture',
  clientId: 'client-calculated-result-fixture',
  tenantId: null,
  metricType,
  healthDay: '2026-12-14',
  periodStartDay: '2026-12-14',
  periodEndDay: '2026-12-14',
  value,
  unit,
  aggregationMethod,
  methodologyVersion: 'HEALTH_AGGREGATION_V2',
  aggregateVersion: 'HEALTH_AGGREGATION_V2',
  availabilityStatus: 'AVAILABLE' as const,
  inputCoverage: { observationCount: 4, complete: true, availableMetricTypes: [metricType], missingMetricTypes: [] },
  provenance: { aggregateSource: 'CANONICAL_RAW_RECOMPUTATION', sourcePriority: 500, latestMeasuredAtISO: '2026-12-14T20:00:00.000Z' },
  sourceProvider: 'health_connect',
  resultRevision: 2,
  calculatedAtISO: '2026-12-14T20:01:00.000Z',
  idempotencyKey: `calculated-health-result:${metricType}:2026-12-14:2`,
  createdAtISO: '2026-12-14T20:01:00.000Z',
  updatedAtISO: '2026-12-14T20:01:00.000Z'
});

test('calculated daily results retain exact daily sums and session durations without raw source metadata', () => {
  const steps = calculatedHealthResultAsCalculationInput(result('steps', 7200, 'count', 'DAILY_SUM'));
  const sleep = calculatedHealthResultAsCalculationInput(result('sleep_minutes', 405, 'min', 'SESSION_AGGREGATE'));
  assert.ok(steps);
  assert.ok(sleep);
  const aggregates = aggregateDaily([steps, sleep], Date.parse('2026-12-15T00:00:00.000Z'));
  assert.equal(aggregates.find((item) => item.metric === 'steps')?.value, 7200);
  assert.equal(aggregates.find((item) => item.metric === 'sleep_minutes')?.value, 405);
  assert.equal(sleep.startAtISO, null);
  assert.equal(sleep.endAtISO, null);
  assert.deepEqual(Object.keys(steps.sourceMetadata ?? {}).sort(), [
    'aggregateSource', 'aggregateVersion', 'aggregationMethod', 'calculationInput',
    'healthDay', 'methodologyVersion', 'resultRevision', 'sourceProvider'
  ]);
  assert.equal(steps.measuredAtISO, '2026-12-14T20:01:00.000Z');
  assert.equal(canonicalHealthDay(steps, 330), '2026-12-14');
});

test('unavailable calculated results remain missing instead of becoming zero-valued inputs', () => {
  const unavailable = result('steps', 7200, 'count', 'DAILY_SUM');
  unavailable.value = null;
  unavailable.availabilityStatus = 'UNAVAILABLE';
  assert.equal(calculatedHealthResultAsCalculationInput(unavailable), null);
});
