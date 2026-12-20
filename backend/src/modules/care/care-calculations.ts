import { aggregateDaily, type DailyAggregate } from '../intelligence/health-aggregation-v1.js';
import { calculateHealthMetrics, type HealthMetrics } from '../health/health-calculations.service.js';
import type { HealthObservationRecord } from '../health/health-observations.repository.js';
import type { HealthScoreRecord } from '../intelligence/health-scores.repository.js';
import type { HealthProfileRecord } from '../platform/platform.types.js';
import type { BiomarkerObservationRecord } from '../biomarkers/biomarkers.repository.js';
import type { AssessmentResultRecord } from '../assessments/assessments.repository.js';

export const CARE_CALCULATION_REGISTRY_VERSION = 'CARE_LONGITUDINAL_V1' as const;

export type CareCalculationState = 'AVAILABLE' | 'PARTIAL' | 'NOT_AVAILABLE';
export type CareCalculationValue = { value: number; unit: string };
export type CareCalculation = {
  id: `CARE-${string}`;
  title: string;
  state: CareCalculationState;
  current: CareCalculationValue | null;
  previous: CareCalculationValue | null;
  change: CareCalculationValue | null;
  period: { startDay: string; endDay: string; previousStartDay: string; previousEndDay: string; days: number };
  coverage: { observedDays: number; expectedDays: number | null; metricTypes: string[] };
  evidenceIds: string[];
  methodologyVersion: string;
  calculatedAtISO: string;
  limitations: string[];
};

export type CareNextAction = {
  id: string;
  title: string;
  detail: string;
  destination: 'HEALTH_DATA' | 'NUTRITION' | 'MEDICATION' | 'ASSESSMENT' | 'CARE_MESSAGES' | 'REPORTS';
  evidenceIds: string[];
};

export type CareCrossDomainInsight = {
  id: string;
  title: string;
  detail: string;
  evidenceIds: string[];
  limitations: string[];
};

type NutritionDay = {
  date: string;
  approved: number;
  outOfPlan: number;
  skipped: number;
  pending: number;
  waterMet: boolean | null;
};
export type CareNutritionPattern = {
  periodDays: number;
  startDate: string;
  endDate: string;
  planAdherencePercent: number | null;
  dailyAdherence: NutritionDay[];
  waterTargetDays: number | null;
};

type MedicationSummary = {
  activeMedicationCount: number;
  sevenDay: { scheduled: number; taken: number; missed: number; skipped: number; adherencePercent: number | null };
  thirtyDay: { scheduled: number; taken: number; missed: number; skipped: number; adherencePercent: number | null };
};

type MindComposite = {
  id: string;
  score: number | null;
  status: string;
  componentCoverage: number;
  calculatedAt: string;
};

export type CareCalculationInput = {
  range: { startDay: string; endDay: string; periodDays: 7 | 30 | 90; previousStartDay: string; previousEndDay: string };
  observations: HealthObservationRecord[];
  latestScores: HealthScoreRecord[];
  scoreHistory: HealthScoreRecord[];
  nutritionPattern: CareNutritionPattern | null;
  previousNutritionPattern: CareNutritionPattern | null;
  medication: MedicationSummary | null;
  previousMedication: MedicationSummary | null;
  biomarkers: BiomarkerObservationRecord[];
  assessments: AssessmentResultRecord[];
  profile: HealthProfileRecord | null;
  mindComposite: MindComposite | null;
  governedGoals: Array<Record<string, unknown>>;
  generatedAtISO: string;
};

const dateInRange = (day: string, startDay: string, endDay: string) => day >= startDay && day <= endDay;
const round = (value: number, digits = 1) => Number(value.toFixed(digits));
const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const evidenceIdsFor = (rows: DailyAggregate[]) => rows.flatMap((row) => row.observationIds.map((id) => `observation:${id}`));
const scoreEvidenceIds = (rows: HealthScoreRecord[]) => rows.map((row) => `score:${row.id}`);

const build = (
  input: CareCalculationInput,
  values: Omit<CareCalculation, 'period' | 'methodologyVersion' | 'calculatedAtISO'>
): CareCalculation => ({
  ...values,
  period: {
    startDay: input.range.startDay,
    endDay: input.range.endDay,
    previousStartDay: input.range.previousStartDay,
    previousEndDay: input.range.previousEndDay,
    days: input.range.periodDays
  },
  methodologyVersion: CARE_CALCULATION_REGISTRY_VERSION,
  calculatedAtISO: input.generatedAtISO
});

const noData = (
  input: CareCalculationInput,
  id: `CARE-${string}`,
  title: string,
  limitation: string,
  evidenceIds: string[] = []
) => build(input, {
  id, title, state: 'NOT_AVAILABLE', current: null, previous: null, change: null,
  coverage: { observedDays: 0, expectedDays: null, metricTypes: [] }, evidenceIds,
  limitations: [limitation]
});

const metricCalculation = (
  input: CareCalculationInput,
  id: `CARE-${string}`,
  title: string,
  metric: string,
  unit: string,
  limitation: string
) => {
  const aggregates = aggregateDaily(input.observations, Date.parse(input.generatedAtISO));
  const current = aggregates.filter((row) => row.metric === metric && dateInRange(row.date, input.range.startDay, input.range.endDay));
  const previous = aggregates.filter((row) => row.metric === metric && dateInRange(row.date, input.range.previousStartDay, input.range.previousEndDay));
  const currentValue = average(current.map((row) => row.value));
  const previousValue = average(previous.map((row) => row.value));
  if (currentValue == null) return noData(input, id, title, limitation);
  return build(input, {
    id,
    title,
    state: previousValue == null ? 'PARTIAL' : 'AVAILABLE',
    current: { value: round(currentValue), unit },
    previous: previousValue == null ? null : { value: round(previousValue), unit },
    change: previousValue == null ? null : { value: round(currentValue - previousValue), unit },
    coverage: { observedDays: current.length, expectedDays: input.range.periodDays, metricTypes: [metric] },
    evidenceIds: [...evidenceIdsFor(current), ...evidenceIdsFor(previous)],
    limitations: previousValue == null ? ['No comparable prior observation period is available.', limitation] : [limitation]
  });
};

const scoreCalculation = (
  input: CareCalculationInput,
  id: `CARE-${string}`,
  title: string,
  scoreType: string,
  limitation: string
) => {
  const usable = input.scoreHistory.filter((score) => score.scoreType === scoreType && score.healthDay && score.scoreValue != null && ['available', 'calculated'].includes(score.scoreStatus));
  const current = usable.filter((score) => dateInRange(score.healthDay!, input.range.startDay, input.range.endDay));
  const previous = usable.filter((score) => dateInRange(score.healthDay!, input.range.previousStartDay, input.range.previousEndDay));
  const currentValue = average(current.map((score) => score.scoreValue!));
  const previousValue = average(previous.map((score) => score.scoreValue!));
  if (currentValue == null) return noData(input, id, title, `No eligible persisted ${title.toLowerCase()} record is available in this period.`);
  return build(input, {
    id,
    title,
    state: previousValue == null ? 'PARTIAL' : 'AVAILABLE',
    current: { value: round(currentValue), unit: '/100' },
    previous: previousValue == null ? null : { value: round(previousValue), unit: '/100' },
    change: previousValue == null ? null : { value: round(currentValue - previousValue), unit: 'points' },
    coverage: { observedDays: current.length, expectedDays: null, metricTypes: [`score:${scoreType}`] },
    evidenceIds: [...scoreEvidenceIds(current), ...scoreEvidenceIds(previous)],
    limitations: [limitation, ...(previousValue == null ? ['No compatible prior score period is available.'] : [])]
  });
};

const nutritionCoverage = (pattern: CareNutritionPattern | null) => {
  if (!pattern) return null;
  const expected = pattern.dailyAdherence.reduce((sum, day) => sum + day.approved + day.outOfPlan + day.skipped + day.pending, 0);
  const recorded = pattern.dailyAdherence.reduce((sum, day) => sum + day.approved + day.outOfPlan + day.skipped, 0);
  return expected > 0 ? { value: round((recorded / expected) * 100), expected, recorded } : null;
};

const activeGoal = (goals: Array<Record<string, unknown>>, kind: string, endDay: string) => {
  const values = goals
    .filter((goal) => goal.goal_kind === kind && goal.status === 'active' && goal.approved === true)
    .filter((goal) => typeof goal.effective_from === 'string' && String(goal.effective_from).slice(0, 10) <= endDay)
    .filter((goal) => goal.effective_through == null || String(goal.effective_through).slice(0, 10) >= endDay)
    .map((goal) => Number(goal.goal_value))
    .filter(Number.isFinite);
  const distinct = [...new Set(values)];
  return distinct.length === 1 && distinct[0] > 0 ? distinct[0] : null;
};

const metricSumByDay = (observations: HealthObservationRecord[], metric: string, startDay: string, endDay: string, generatedAtISO: string) => {
  const rows = aggregateDaily(observations, Date.parse(generatedAtISO)).filter((row) => row.metric === metric && dateInRange(row.date, startDay, endDay));
  return { rows, average: average(rows.map((row) => row.value)) };
};

const healthMetrics = (profile: HealthProfileRecord | null, generatedAtISO: string): HealthMetrics | null => profile ? calculateHealthMetrics({
  age: profile.calculatedAge,
  gender: profile.gender,
  heightCm: profile.heightCm,
  weightKg: profile.currentWeightKg,
  waistCm: profile.waistCm,
  hipCm: profile.hipCm,
  neckCm: profile.neckCm,
  activityLevel: profile.activityLevel
}, generatedAtISO) : null;

export const buildCareCalculations = (input: CareCalculationInput) => {
  const calculations: CareCalculation[] = [];
  const nutritionEvidence = input.nutritionPattern ? [`nutrition:${input.nutritionPattern.endDate}`] : [];
  const previousNutritionEvidence = input.previousNutritionPattern ? [`nutrition:${input.previousNutritionPattern.endDate}`] : [];
  const nutritionAvailable = input.nutritionPattern?.periodDays === input.range.periodDays;
  const coverage = nutritionCoverage(input.nutritionPattern);
  const previousCoverage = nutritionCoverage(input.previousNutritionPattern);
  calculations.push(nutritionAvailable && input.nutritionPattern?.planAdherencePercent != null
    ? build(input, {
        id: 'CARE-001', title: 'Diet adherence', state: input.previousNutritionPattern?.planAdherencePercent == null ? 'PARTIAL' : 'AVAILABLE',
        current: { value: input.nutritionPattern.planAdherencePercent, unit: '%' },
        previous: input.previousNutritionPattern?.planAdherencePercent == null ? null : { value: input.previousNutritionPattern.planAdherencePercent, unit: '%' },
        change: input.previousNutritionPattern?.planAdherencePercent == null ? null : { value: input.nutritionPattern.planAdherencePercent - input.previousNutritionPattern.planAdherencePercent, unit: 'points' },
        coverage: { observedDays: input.nutritionPattern.dailyAdherence.length, expectedDays: input.nutritionPattern.periodDays, metricTypes: ['published_plan_adherence'] },
        evidenceIds: [...nutritionEvidence, ...previousNutritionEvidence],
        limitations: ['Uses the existing published-plan adherence projection; arbitrary food diary entries are not counted as confirmed adherence.']
      })
    : noData(input, 'CARE-001', 'Diet adherence', 'The existing published-plan adherence authority currently provides a 7-day completed pattern only.', nutritionEvidence));
  calculations.push(coverage
    ? build(input, {
        id: 'CARE-002', title: 'Meal logging consistency', state: previousCoverage ? 'AVAILABLE' : 'PARTIAL',
        current: { value: coverage.value, unit: '%' }, previous: previousCoverage ? { value: previousCoverage.value, unit: '%' } : null,
        change: previousCoverage ? { value: coverage.value - previousCoverage.value, unit: 'points' } : null,
        coverage: { observedDays: input.nutritionPattern!.dailyAdherence.length, expectedDays: input.nutritionPattern!.periodDays, metricTypes: ['published_meal_record'] },
        evidenceIds: [...nutritionEvidence, ...previousNutritionEvidence],
        limitations: ['This is recorded meal coverage, not nutritional adherence. The current published-plan authority provides a 7-day pattern.']
      })
    : noData(input, 'CARE-002', 'Meal logging consistency', 'No applicable published-plan meal records are available.', nutritionEvidence));

  const medicationWindow = input.range.periodDays === 7 ? 'sevenDay' : input.range.periodDays === 30 ? 'thirtyDay' : null;
  const medicationCurrent = medicationWindow && input.medication ? input.medication[medicationWindow] : null;
  const medicationPrevious = medicationWindow && input.previousMedication ? input.previousMedication[medicationWindow] : null;
  calculations.push(medicationCurrent?.adherencePercent != null
    ? build(input, {
        id: 'CARE-003', title: 'Medication adherence', state: medicationPrevious?.adherencePercent == null ? 'PARTIAL' : 'AVAILABLE',
        current: { value: medicationCurrent.adherencePercent, unit: '%' }, previous: medicationPrevious?.adherencePercent == null ? null : { value: medicationPrevious.adherencePercent, unit: '%' },
        change: medicationPrevious?.adherencePercent == null ? null : { value: medicationCurrent.adherencePercent - medicationPrevious.adherencePercent, unit: 'points' },
        coverage: { observedDays: medicationCurrent.scheduled, expectedDays: medicationCurrent.scheduled, metricTypes: ['medication_schedule'] },
        evidenceIds: input.medication ? [`medication:${input.range.endDay}`] : [],
        limitations: ['Uses the existing medication schedule and adherence authority. Future doses and schedule changes retain their existing semantics.']
      })
    : noData(input, 'CARE-003', 'Medication adherence', medicationWindow ? 'No applicable scheduled medication doses are available for this period.' : 'The existing medication authority supports 7-day and 30-day summaries only.'));
  calculations.push(medicationCurrent && medicationCurrent.scheduled > 0
    ? build(input, {
        id: 'CARE-004', title: 'Medication exceptions', state: 'AVAILABLE',
        current: { value: medicationCurrent.missed + medicationCurrent.skipped, unit: 'doses' }, previous: medicationPrevious ? { value: medicationPrevious.missed + medicationPrevious.skipped, unit: 'doses' } : null,
        change: medicationPrevious ? { value: (medicationCurrent.missed + medicationCurrent.skipped) - (medicationPrevious.missed + medicationPrevious.skipped), unit: 'doses' } : null,
        coverage: { observedDays: medicationCurrent.scheduled, expectedDays: medicationCurrent.scheduled, metricTypes: ['medication_schedule'] },
        evidenceIds: input.medication ? [`medication:${input.range.endDay}`] : [],
        limitations: ['Counts the existing missed and skipped-dose outcomes; it does not create a new medication exception policy.']
      })
    : noData(input, 'CARE-004', 'Medication exceptions', medicationWindow ? 'No applicable medication schedule is available for this period.' : 'The existing medication authority supports 7-day and 30-day summaries only.'));

  const steps = metricSumByDay(input.observations, 'steps', input.range.startDay, input.range.endDay, input.generatedAtISO);
  const stepGoal = activeGoal(input.governedGoals, 'steps', input.range.endDay);
  calculations.push(stepGoal != null && steps.rows.length
    ? build(input, {
        id: 'CARE-005', title: 'Activity target achievement', state: 'AVAILABLE',
        current: { value: round((steps.rows.filter((row) => row.value >= stepGoal).length / steps.rows.length) * 100), unit: '%' }, previous: null, change: null,
        coverage: { observedDays: steps.rows.length, expectedDays: input.range.periodDays, metricTypes: ['steps'] }, evidenceIds: evidenceIdsFor(steps.rows),
        limitations: ['Uses the single unambiguous active governed steps target. Missing activity observations are not treated as zero.']
      })
    : noData(input, 'CARE-005', 'Activity target achievement', stepGoal == null ? 'No single applicable governed activity target is available for this period.' : 'No canonical step observations are available for this period.'));
  calculations.push(metricCalculation(input, 'CARE-006', 'Activity consistency', 'steps', 'steps/day', 'Canonical daily step averages are compared only for recorded days.'));
  const hydration = metricSumByDay(input.observations, 'hydration_ml', input.range.startDay, input.range.endDay, input.generatedAtISO);
  calculations.push(input.nutritionPattern?.waterTargetDays != null
    ? build(input, {
        id: 'CARE-007', title: 'Hydration achievement', state: 'AVAILABLE',
        current: { value: round((input.nutritionPattern.waterTargetDays / input.nutritionPattern.periodDays) * 100), unit: '%' }, previous: input.previousNutritionPattern?.waterTargetDays == null ? null : { value: round((input.previousNutritionPattern.waterTargetDays / input.previousNutritionPattern.periodDays) * 100), unit: '%' },
        change: null, coverage: { observedDays: hydration.rows.length, expectedDays: input.nutritionPattern.periodDays, metricTypes: ['hydration_ml', 'published_plan_hydration_target'] }, evidenceIds: [...nutritionEvidence, ...evidenceIdsFor(hydration.rows)],
        limitations: ['Uses the existing published-plan hydration target. Missing hydration records remain missing.']
      })
    : noData(input, 'CARE-007', 'Hydration achievement', 'No existing applicable hydration target is available from the published plan.', evidenceIdsFor(hydration.rows)));
  calculations.push(metricCalculation(input, 'CARE-008', 'Sleep consistency', 'sleep_minutes', 'min/night', 'Canonical sleep duration is shown as a recorded-day average; this is not a competing sleep score.'));
  calculations.push(scoreCalculation(input, 'CARE-009', 'Recovery trend', 'recovery', 'Uses existing persisted Recovery scores and their recorded methodology.'));
  calculations.push(scoreCalculation(input, 'CARE-010', 'Calm trend', 'calm', 'Uses existing persisted Calm scores and does not alter their methodology.'));
  const mindScores = input.scoreHistory.filter((score) => score.scoreType === 'mind');
  calculations.push(mindScores.length ? scoreCalculation(input, 'CARE-011', 'Mind trend', 'mind', 'Uses only existing persisted Mind composite records.') : input.mindComposite
    ? build(input, { id: 'CARE-011', title: 'Mind trend', state: input.mindComposite.score == null ? 'PARTIAL' : 'AVAILABLE', current: input.mindComposite.score == null ? null : { value: input.mindComposite.score, unit: '/100' }, previous: null, change: null, coverage: { observedDays: 1, expectedDays: null, metricTypes: ['mind_check_in'] }, evidenceIds: [`mind:${input.mindComposite.id}`], limitations: ['Only the current compatible Mind composite is available; no prior compatible period is available.'] })
    : noData(input, 'CARE-011', 'Mind trend', 'No compatible Mind composite is available.'));

  const compatibleAssessments = input.assessments.filter((item) => item.assessmentType === 'PSS10');
  const currentAssessments = compatibleAssessments.filter((item) => dateInRange(item.completedAtISO.slice(0, 10), input.range.startDay, input.range.endDay));
  const previousAssessments = compatibleAssessments.filter((item) => dateInRange(item.completedAtISO.slice(0, 10), input.range.previousStartDay, input.range.previousEndDay) && currentAssessments.some((current) => current.instrumentVersion === item.instrumentVersion && current.scoringVersion === item.scoringVersion));
  const currentStress = average(currentAssessments.map((item) => item.rawScore));
  const previousStress = average(previousAssessments.map((item) => item.rawScore));
  calculations.push(currentStress == null ? noData(input, 'CARE-012', 'Stress trend', 'No completed compatible stress assessment is available in this period.') : build(input, {
    id: 'CARE-012', title: 'Stress trend', state: previousStress == null ? 'PARTIAL' : 'AVAILABLE', current: { value: round(currentStress), unit: 'PSS-10' }, previous: previousStress == null ? null : { value: round(previousStress), unit: 'PSS-10' }, change: previousStress == null ? null : { value: round(currentStress - previousStress), unit: 'points' }, coverage: { observedDays: currentAssessments.length, expectedDays: null, metricTypes: ['PSS10'] }, evidenceIds: currentAssessments.map((item) => `assessment:${item.id}`), limitations: ['Only compatible PSS-10 instrument and scoring versions are compared; no clinical interpretation is added.']
  }));
  calculations.push(metricCalculation(input, 'CARE-013', 'Weight trend', 'weight', 'kg', 'Weight change is descriptive only and is not classified as improvement or deterioration.'));
  const metrics = healthMetrics(input.profile, input.generatedAtISO);
  calculations.push(metrics?.bmi.status === 'AVAILABLE'
    ? build(input, { id: 'CARE-014', title: 'BMI intelligence', state: 'AVAILABLE', current: { value: metrics.bmi.value, unit: metrics.bmi.unit }, previous: null, change: null, coverage: { observedDays: 1, expectedDays: null, metricTypes: ['profile_height', 'profile_weight'] }, evidenceIds: input.profile ? [`profile:${input.profile.id}`] : [], limitations: [`Uses ${metrics.bmi.formulaVersion}; historical change needs dated profile measurements.`] })
    : noData(input, 'CARE-014', 'BMI intelligence', metrics?.bmi.status === 'NOT_AVAILABLE' ? metrics.bmi.reason : 'Height and weight are required by the existing BMI authority.'));
  calculations.push(metrics?.tdee.status === 'AVAILABLE' && metrics.bmr.status === 'AVAILABLE'
    ? build(input, { id: 'CARE-015', title: 'Energy requirement intelligence', state: 'AVAILABLE', current: { value: metrics.tdee.value, unit: metrics.tdee.unit }, previous: null, change: null, coverage: { observedDays: 1, expectedDays: null, metricTypes: ['profile_energy_inputs'] }, evidenceIds: input.profile ? [`profile:${input.profile.id}`] : [], limitations: [`Current TDEE estimate and BMR are available from ${metrics.tdee.formulaVersion}; a dated prior profile is required for a period comparison.`] })
    : noData(input, 'CARE-015', 'Energy requirement intelligence', metrics?.tdee.status === 'NOT_AVAILABLE' ? metrics.tdee.reason : 'A complete health profile is required by the existing BMR/TDEE authority.'));
  calculations.push(noData(input, 'CARE-016', 'Energy balance', 'No existing complete comparable energy-intake authority is available for this period; incomplete nutrition records are not converted into a balance estimate.'));
  calculations.push(metricCalculation(input, 'CARE-017', 'Cardiovascular trends', 'resting_heart_rate', 'bpm', 'Canonical resting heart-rate observations are averaged only across recorded days.'));

  const validated = input.biomarkers.filter((item) => item.validationStatus === 'validated');
  const latestBiomarker = validated[0] ?? null;
  const priorBiomarker = latestBiomarker ? validated.find((item) => item.biomarkerId === latestBiomarker.biomarkerId && item.unit === latestBiomarker.unit && item.id !== latestBiomarker.id) ?? null : null;
  calculations.push(latestBiomarker ? build(input, { id: 'CARE-018', title: 'Biomarker trends', state: priorBiomarker ? 'AVAILABLE' : 'PARTIAL', current: { value: latestBiomarker.value, unit: latestBiomarker.unit }, previous: priorBiomarker ? { value: priorBiomarker.value, unit: priorBiomarker.unit } : null, change: priorBiomarker ? { value: round(latestBiomarker.value - priorBiomarker.value), unit: latestBiomarker.unit } : null, coverage: { observedDays: 1, expectedDays: null, metricTypes: [`biomarker:${latestBiomarker.biomarkerName}`] }, evidenceIds: [`biomarker:${latestBiomarker.id}`, ...(priorBiomarker ? [`biomarker:${priorBiomarker.id}`] : [])], limitations: ['Compares the same validated biomarker only when the units match.'] }) : noData(input, 'CARE-018', 'Biomarker trends', 'No validated biomarker observation is available.'));
  calculations.push(latestBiomarker?.referenceRange ? build(input, { id: 'CARE-019', title: 'Laboratory reference-range observations', state: 'AVAILABLE', current: { value: latestBiomarker.value, unit: latestBiomarker.unit }, previous: null, change: null, coverage: { observedDays: 1, expectedDays: null, metricTypes: [`biomarker:${latestBiomarker.biomarkerName}`] }, evidenceIds: [`biomarker:${latestBiomarker.id}`], limitations: [`Shows the reported reference range (${latestBiomarker.referenceRange}) without diagnosis or independently inferred range.`] }) : noData(input, 'CARE-019', 'Laboratory reference-range observations', 'No validated biomarker with a reported reference range is available.'));
  calculations.push(input.profile ? build(input, { id: 'CARE-020', title: 'Lifestyle consistency', state: 'PARTIAL', current: null, previous: null, change: null, coverage: { observedDays: 1, expectedDays: null, metricTypes: ['health_profile'] }, evidenceIds: [`profile:${input.profile.id}`], limitations: ['Existing lifestyle profile information is available, but there is no approved longitudinal lifestyle consistency authority.'] }) : noData(input, 'CARE-020', 'Lifestyle consistency', 'No active health profile is available.'));
  const newestAssessment = compatibleAssessments[0] ?? null;
  calculations.push(newestAssessment ? build(input, { id: 'CARE-021', title: 'Assessment freshness', state: 'AVAILABLE', current: { value: Math.max(0, Math.floor((Date.parse(input.generatedAtISO) - Date.parse(newestAssessment.completedAtISO)) / 86_400_000)), unit: 'days since completion' }, previous: null, change: null, coverage: { observedDays: 1, expectedDays: null, metricTypes: ['PSS10'] }, evidenceIds: [`assessment:${newestAssessment.id}`], limitations: ['Shows elapsed time only; no reassessment interval is inferred because none is configured by the existing authority.'] }) : noData(input, 'CARE-021', 'Assessment freshness', 'No completed assessment is available.'));
  const allAggregates = aggregateDaily(input.observations, Date.parse(input.generatedAtISO));
  const currentAggregates = allAggregates.filter((row) => dateInRange(row.date, input.range.startDay, input.range.endDay));
  calculations.push(currentAggregates.length
    ? build(input, { id: 'CARE-022', title: 'Evidence completeness', state: 'AVAILABLE', current: { value: new Set(currentAggregates.map((row) => row.metric)).size, unit: 'available metric types' }, previous: null, change: null, coverage: { observedDays: new Set(currentAggregates.map((row) => row.date)).size, expectedDays: null, metricTypes: [...new Set(currentAggregates.map((row) => row.metric))].sort() }, evidenceIds: evidenceIdsFor(currentAggregates), limitations: ['Reports available canonical observation coverage only. No expected-data denominator is invented.'] })
    : noData(input, 'CARE-022', 'Evidence completeness', 'No eligible canonical observations are available in this period.'));
  return calculations;
};

export const buildCareCrossDomainInsights = (calculations: CareCalculation[]): CareCrossDomainInsight[] => {
  const byId = new Map(calculations.map((calculation) => [calculation.id, calculation]));
  const result: CareCrossDomainInsight[] = [];
  const linked = (id: `CARE-${string}`, other: `CARE-${string}`, title: string, detail: string) => {
    const first = byId.get(id);
    const second = byId.get(other);
    if (!first?.current || !second?.current || !first.evidenceIds.length || !second.evidenceIds.length) return;
    result.push({ id: `cross:${id}:${other}`, title, detail, evidenceIds: [...first.evidenceIds.slice(0, 2), ...second.evidenceIds.slice(0, 2)], limitations: ['This is an evidence-overlap observation, not a causal conclusion.'] });
  };
  linked('CARE-008', 'CARE-009', 'Sleep and Recovery records overlap', 'Recorded sleep and persisted Recovery evidence are both available in this selected period.');
  linked('CARE-006', 'CARE-017', 'Activity and cardiovascular records overlap', 'Recorded activity and cardiovascular evidence are both available in this selected period.');
  linked('CARE-007', 'CARE-006', 'Hydration and activity records overlap', 'Recorded hydration-target and activity evidence are both available in this selected period.');
  linked('CARE-010', 'CARE-011', 'Calm and Mind records overlap', 'Persisted Calm and Mind evidence are both available in this selected period.');
  return result;
};

export const buildCareNextActions = (calculations: CareCalculation[]): CareNextAction[] => {
  const result: CareNextAction[] = [];
  const find = (id: `CARE-${string}`) => calculations.find((calculation) => calculation.id === id);
  const unavailable = find('CARE-022');
  if (!unavailable?.current?.value) result.push({ id: 'action:connect-health', title: 'Connect health data', detail: 'Sync eligible device information to make canonical evidence available.', destination: 'HEALTH_DATA', evidenceIds: [] });
  const medication = find('CARE-003');
  if (medication?.state === 'NOT_AVAILABLE') result.push({ id: 'action:medication', title: 'Review medications', detail: 'Medication monitoring becomes available when active schedules and acknowledgements exist.', destination: 'MEDICATION', evidenceIds: medication.evidenceIds });
  const nutrition = find('CARE-001');
  if (nutrition?.state === 'NOT_AVAILABLE') result.push({ id: 'action:nutrition', title: 'Review your nutrition plan', detail: 'A current published plan and recorded meal choices are required for plan-adherence evidence.', destination: 'NUTRITION', evidenceIds: nutrition.evidenceIds });
  const stress = find('CARE-012');
  if (stress?.state === 'NOT_AVAILABLE') result.push({ id: 'action:assessment', title: 'Complete a stress check-in', detail: 'A completed compatible assessment is required before its history can be shown.', destination: 'ASSESSMENT', evidenceIds: stress.evidenceIds });
  return result;
};
