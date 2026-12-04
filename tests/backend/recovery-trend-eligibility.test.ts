import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRecoveryTrendEligible,
  projectRecoveryTrendDays,
  projectRecoveryTrendScores,
  registrationHealthDayFor
} from '../../backend/src/modules/intelligence/recovery-trend-eligibility.ts';

test('registration health day uses the authenticated account creation timestamp in the requested health timezone', () => {
  assert.equal(registrationHealthDayFor('2026-12-03T18:45:00.000Z', 'Asia/Kolkata'), '2026-12-04');
  assert.equal(registrationHealthDayFor('invalid', 'Asia/Kolkata'), null);
  assert.equal(registrationHealthDayFor('2026-12-03T18:45:00.000Z', 'invalid/timezone'), null);
});

test('Recovery Trend projection nulls only ineligible display values and leaves raw score input untouched', () => {
  const raw = [
    { healthDay: '2026-12-02', scoreValue: 72 },
    { healthDay: '2026-12-03', scoreValue: 76 }
  ];
  const projection = projectRecoveryTrendScores(raw, '2026-12-03');
  assert.deepEqual(projection.map((item) => item.scoreValue), [null, 76]);
  assert.deepEqual(raw.map((item) => item.scoreValue), [72, 76]);
  assert.equal(isRecoveryTrendEligible('2026-12-02', null), false);
});

test('dynamic Star Orb trend preserves post-registration values and returns pre-registration dates as null gaps', () => {
  const score = (score: number) => ({ score, status: 'CALCULATED', calculatedAt: '2026-12-03T10:00:00.000Z', methodologyVersion: 'STAR_ORB_V1' });
  const trend = projectRecoveryTrendDays([
    { healthDay: '2026-12-02', recovery: score(62) },
    { healthDay: '2026-12-03', recovery: score(71) }
  ], '2026-12-03');
  assert.deepEqual(trend.map((item) => [item.healthDay, item.score, item.eligibleForRecoveryTrend]), [
    ['2026-12-02', null, false],
    ['2026-12-03', 71, true]
  ]);
});
