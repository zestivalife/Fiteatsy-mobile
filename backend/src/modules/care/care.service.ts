import { listBiomarkerHistory } from '../biomarkers/biomarkers.repository.js';
import { type HealthObservationRecord } from '../health/health-observations.repository.js';
import { listHealthCalculationInputs } from '../health/health-calculation-inputs.repository.js';
import { listHealthScoreHistory, listLatestHealthScores, type HealthScoreRecord, type HealthScoreType } from '../intelligence/health-scores.repository.js';
import { getMindComposite } from '../intelligence/mind-composite.service.js';
import { listGovernedGoals } from '../intelligence/governed-goals.repository.js';
import { getMedicationMonitoringForOwner } from '../medications/medications.service.js';
import { getClientNutritionPattern } from '../nutrition/nutrition.service.js';
import { getCareCaseByClientId, getHealthProfileByClientId, listHealthEvents } from '../platform/platform.store.js';
import type { ClientOwnershipContext } from '../platform/platform.types.js';
import { listReports } from '../reports/reports.store.js';
import { listAssessmentResults } from '../assessments/assessments.repository.js';
import { buildCareCalculations, buildCareCrossDomainInsights, buildCareNextActions } from './care-calculations.js';

export const CARE_PERIODS = [7, 30, 90] as const;
export type CarePeriodDays = (typeof CARE_PERIODS)[number];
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

export type CareInsight = {
  id: string;
  domain: 'recovery' | 'activity' | 'sleep' | 'calm' | 'mind' | 'nutrition' | 'medication' | 'body' | 'reports';
  state: 'AVAILABLE' | 'PARTIAL' | 'NOT_AVAILABLE';
  title: string;
  detail: string;
  evidenceIds: string[];
};

type CareRange = { startDay: string; endDay: string; periodDays: CarePeriodDays };
type CareOwner = ClientOwnershipContext & { tenantId?: string };

const scoreLabels: Partial<Record<HealthScoreType, string>> = {
  recovery: 'Recovery', activity: 'Activity', sleep: 'Sleep', calm: 'Calm', mind: 'Mind', nutrition: 'Nutrition', overall: 'Overall health', health_intelligence: 'Health intelligence', stress_recovery: 'Stress recovery', energy_balance: 'Energy balance', body_support: 'Body support'
};
const toDay = (value: Date) => value.toISOString().slice(0, 10);
const addDays = (day: string, offset: number) => {
  const value = new Date(`${day}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return toDay(value);
};
const isValidDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00.000Z`));
const healthDayForObservation = (observation: HealthObservationRecord) =>
  observation.sourceProvider === 'calculated_result' && typeof observation.sourceMetadata?.healthDay === 'string'
    ? observation.sourceMetadata.healthDay
    : observation.measuredAtISO.slice(0, 10);

export const resolveCareRange = (periodDays: CarePeriodDays, healthDay: string): CareRange => {
  if (!CARE_PERIODS.includes(periodDays)) throw new RangeError('Unsupported Care period.');
  if (!isValidDay(healthDay)) throw new RangeError('Care health day must use YYYY-MM-DD.');
  return { periodDays, endDay: healthDay, startDay: addDays(healthDay, -(periodDays - 1)) };
};

const scoreEvidence = (score: HealthScoreRecord): CareEvidence => ({
  id: `score:${score.id}`,
  kind: 'score',
  scope: 'HEALTH_SUMMARY',
  title: `${scoreLabels[score.scoreType] ?? score.scoreType} score`,
  summary: score.scoreValue == null
    ? `${score.scoreStatus.replace(/_/g, ' ')} for ${score.healthDay ?? 'the latest health day'}.`
    : `${score.scoreStatus.replace(/_/g, ' ')} from the existing ${score.calculationVersion} record.`,
  occurredAtISO: score.calculatedAtISO,
  healthDay: score.healthDay,
  source: `health_scores:${score.calculationVersion}`
});

const observationEvidence = (observation: HealthObservationRecord): CareEvidence => {
  if (observation.sourceProvider === 'calculated_result') {
    const metadata = observation.sourceMetadata ?? {};
    const coverage = metadata.resultRevision == null ? 'coverage not reported' : `revision ${String(metadata.resultRevision)}`;
    return {
      id: `observation:${observation.id}`,
      kind: 'observation',
      scope: 'MEASUREMENTS',
      title: `Calculated ${observation.metricType.replace(/_/g, ' ')} result`,
      summary: `Daily calculated result using ${String(metadata.methodologyVersion ?? 'the approved methodology')} (${coverage}).`,
      occurredAtISO: observation.providerUpdatedAtISO ?? observation.measuredAtISO,
      healthDay: healthDayForObservation(observation),
      source: 'calculated_health_result'
    };
  }
  return {
    id: `observation:${observation.id}`,
    kind: 'observation',
    scope: 'MEASUREMENTS',
    title: observation.metricType.replace(/_/g, ' '),
    summary: `Recorded by ${observation.sourceProvider} with ${observation.qualityStatus} quality status.`,
    occurredAtISO: observation.measuredAtISO,
    healthDay: healthDayForObservation(observation),
    source: observation.sourceProvider
  };
};

const scoreTypesForCare = ['recovery', 'activity', 'sleep', 'calm', 'nutrition', 'mind'] as const satisfies readonly HealthScoreType[];
const latestByType = (scores: HealthScoreRecord[]) => new Map(scores.map((score) => [score.scoreType, score]));
const scoreInsight = (scoreType: (typeof scoreTypesForCare)[number], score: HealthScoreRecord | undefined): CareInsight => {
  const label = scoreLabels[scoreType] ?? scoreType;
  if (!score) return { id: `insight:${scoreType}`, domain: scoreType, state: 'NOT_AVAILABLE', title: `${label} is not available`, detail: 'No persisted score is available yet.', evidenceIds: [] };
  const isAvailable = score.scoreValue != null && ['available', 'calculated'].includes(score.scoreStatus);
  return {
    id: `insight:${scoreType}`, domain: scoreType, state: isAvailable ? 'AVAILABLE' : 'PARTIAL',
    title: isAvailable ? `${label} score available` : `${label} status`,
    detail: isAvailable ? `Shown from the existing ${score.calculationVersion} score record for ${score.healthDay ?? 'the latest recorded day'}.` : `The current score record is ${score.scoreStatus.replace(/_/g, ' ')}.`,
    evidenceIds: [`score:${score.id}`]
  };
};

/** Care is read-only: it projects authenticated persisted records and never recalculates scores or writes clinical data. */
export const getCareOverview = async (owner: CareOwner, input: { periodDays: CarePeriodDays; healthDay: string }) => {
  const range = resolveCareRange(input.periodDays, input.healthDay);
  const previousEndDay = addDays(range.startDay, -1);
  const previousStartDay = addDays(previousEndDay, -(range.periodDays - 1));
  const generatedAtISO = new Date().toISOString();
  const [latestScores, scoreHistory, observations, nutritionPattern, previousNutritionPattern, medicationMonitoring, previousMedicationMonitoring, biomarkers, reports, profile, careCase, mindComposite, assessments, governedGoals] = await Promise.all([
    listLatestHealthScores(owner),
    listHealthScoreHistory(owner, { limit: 500, offset: 0 }),
    listHealthCalculationInputs(owner, { fromISO: `${previousStartDay}T00:00:00.000Z`, throughISO: `${addDays(range.endDay, 1)}T00:00:00.000Z` }),
    getClientNutritionPattern(owner, range.endDay),
    getClientNutritionPattern(owner, previousEndDay),
    getMedicationMonitoringForOwner(owner, new Date(`${range.endDay}T12:00:00.000Z`)),
    getMedicationMonitoringForOwner(owner, new Date(`${previousEndDay}T12:00:00.000Z`)),
    listBiomarkerHistory(owner, { limit: 100, offset: 0 }),
    listReports({ userId: owner.accountId, clientId: owner.clientId }),
    getHealthProfileByClientId(owner.clientId),
    getCareCaseByClientId(owner.clientId),
    getMindComposite(owner.accountId, owner.clientId, range.endDay),
    listAssessmentResults(owner, 100),
    owner.tenantId ? listGovernedGoals({ accountId: owner.accountId, clientId: owner.clientId, tenantId: owner.tenantId }) : Promise.resolve([])
  ]);
  const currentByType = latestByType(latestScores);
  const rangeScores = scoreHistory.filter((score) => score.healthDay != null && score.healthDay >= range.startDay && score.healthDay <= range.endDay);
  const currentObservations = observations.filter((item) => {
    const healthDay = healthDayForObservation(item);
    return healthDay >= range.startDay && healthDay <= range.endDay;
  });
  const evidence: CareEvidence[] = [
    ...latestScores.map(scoreEvidence),
    ...currentObservations.map(observationEvidence),
    ...biomarkers.map((item) => ({ id: `biomarker:${item.id}`, kind: 'biomarker' as const, scope: 'BIOMARKERS' as const, title: item.biomarkerName, summary: `${item.validationStatus.replace(/_/g, ' ')} biomarker observation.`, occurredAtISO: `${item.testDate}T12:00:00.000Z`, healthDay: item.testDate, source: item.sourceReportId ? 'health_report' : 'biomarker_observation' })),
    ...reports.map((report) => ({ id: `report:${report.id}`, kind: 'report' as const, scope: 'HEALTH_SUMMARY' as const, title: report.fileName, summary: `${report.reportType} report is ${report.status.replace(/_/g, ' ').toLowerCase()}.`, occurredAtISO: report.reportDate ? `${report.reportDate}T12:00:00.000Z` : report.createdAtISO, healthDay: report.reportDate ?? report.createdAtISO.slice(0, 10), source: 'health_reports' }))
  ];
  if (mindComposite) evidence.push({ id: `mind:${mindComposite.id}`, kind: 'mind_check_in', scope: 'HEALTH_SUMMARY', title: 'Mind check-in', summary: `Daily self-report check-in with ${mindComposite.componentCoverage}% component coverage.`, occurredAtISO: mindComposite.calculatedAt, healthDay: mindComposite.healthDay, source: mindComposite.methodologyVersion });
  if (nutritionPattern) evidence.push({ id: `nutrition:${nutritionPattern.endDate}`, kind: 'nutrition', scope: 'DIET_PLANS', title: 'Nutrition pattern', summary: nutritionPattern.planAdherencePercent == null ? 'Published-plan activity is available without a completed adherence percentage.' : 'Published-plan adherence is available for the current pattern window.', occurredAtISO: `${nutritionPattern.endDate}T12:00:00.000Z`, healthDay: nutritionPattern.endDate, source: 'published_diet_plan' });
  if (medicationMonitoring.summary.activeMedicationCount > 0) evidence.push({ id: `medication:${range.endDay}`, kind: 'medication', scope: 'HEALTH_SUMMARY', title: 'Medication adherence', summary: 'Medication monitoring is available from recorded schedules and acknowledgements.', occurredAtISO: `${range.endDay}T12:00:00.000Z`, healthDay: range.endDay, source: 'medication_monitoring' });
  if (profile) evidence.push({ id: `profile:${profile.id}`, kind: 'profile', scope: 'PROFILE', title: 'Health profile', summary: 'Current profile details are available.', occurredAtISO: profile.updatedAtISO, healthDay: profile.updatedAtISO.slice(0, 10), source: 'health_profile' });

  const insights: CareInsight[] = scoreTypesForCare.map((scoreType) => scoreInsight(scoreType, currentByType.get(scoreType)));
  const medicationEvidence = evidence.find((item) => item.kind === 'medication');
  const biomarkerEvidence = evidence.filter((item) => item.kind === 'biomarker');
  const reportEvidence = evidence.filter((item) => item.kind === 'report');
  insights.push(
    { id: 'insight:medication', domain: 'medication', state: medicationEvidence ? 'AVAILABLE' : 'NOT_AVAILABLE', title: medicationEvidence ? 'Medication monitoring available' : 'Medication monitoring is not available', detail: medicationEvidence ? 'Shown from existing medication schedules and acknowledgements.' : 'No active medication monitoring records are available.', evidenceIds: medicationEvidence ? [medicationEvidence.id] : [] },
    { id: 'insight:body', domain: 'body', state: biomarkerEvidence.length ? 'AVAILABLE' : 'NOT_AVAILABLE', title: biomarkerEvidence.length ? 'Body measures available' : 'Body measures are not available', detail: biomarkerEvidence.length ? 'Shown from existing biomarker observations.' : 'No biomarker observations are available.', evidenceIds: biomarkerEvidence.slice(0, 3).map((item) => item.id) },
    { id: 'insight:reports', domain: 'reports', state: reportEvidence.length ? 'AVAILABLE' : 'NOT_AVAILABLE', title: reportEvidence.length ? 'Health reports available' : 'Health reports are not available', detail: reportEvidence.length ? 'Shown from the existing published report list.' : 'No published or partially validated reports are available.', evidenceIds: reportEvidence.slice(0, 3).map((item) => item.id) }
  );
  const calculations = buildCareCalculations({
    range: { ...range, previousStartDay, previousEndDay },
    observations,
    latestScores,
    scoreHistory,
    nutritionPattern,
    previousNutritionPattern,
    medication: medicationMonitoring.summary,
    previousMedication: previousMedicationMonitoring.summary,
    biomarkers,
    assessments,
    profile,
    mindComposite,
    governedGoals: governedGoals as Array<Record<string, unknown>>,
    generatedAtISO
  });
  const crossDomainInsights = buildCareCrossDomainInsights(calculations);
  const nextActions = buildCareNextActions(calculations);
  const consistencyDays = new Set(rangeScores.map((score) => score.healthDay).filter((value): value is string => Boolean(value))).size;
  const timeline = careCase ? (await listHealthEvents(careCase.id)).filter((item) => item.eventTimeISO.slice(0, 10) >= range.startDay && item.eventTimeISO.slice(0, 10) <= range.endDay).slice(0, 30).map((item) => ({ id: `timeline:${item.id}`, title: item.summary, occurredAtISO: item.eventTimeISO, kind: item.type })) : [];
  return {
    range, generatedAtISO, scores: scoreTypesForCare.map((scoreType) => currentByType.get(scoreType) ?? null),
    consistency: { scoreDays: consistencyDays, sourceDays: new Set(currentObservations.map((item) => item.measuredAtISO.slice(0, 10))).size, availableMetricTypes: Array.from(new Set(currentObservations.map((item) => item.metricType))).sort() },
    insights,
    calculations,
    crossDomainInsights,
    nextActions,
    trends: scoreTypesForCare.map((scoreType) => ({ scoreType, values: rangeScores.filter((score) => score.scoreType === scoreType).map((score) => ({ healthDay: score.healthDay, scoreValue: score.scoreValue, scoreStatus: score.scoreStatus, calculatedAtISO: score.calculatedAtISO, calculationVersion: score.calculationVersion })) })),
    nutrition: nutritionPattern, medication: medicationMonitoring.summary, reports: { count: reports.length, latestEvidenceIds: reportEvidence.slice(0, 3).map((item) => item.id) }, body: { biomarkerCount: biomarkers.length, latestEvidenceIds: biomarkerEvidence.slice(0, 3).map((item) => item.id) }, profile: profile ? { evidenceId: `profile:${profile.id}`, wellnessGoals: profile.wellnessGoals, updatedAtISO: profile.updatedAtISO } : null, timeline, evidence
  };
};

export const getCareEvidence = async (owner: ClientOwnershipContext, evidenceId: string, healthDay: string) => {
  const overview = await getCareOverview(owner, { periodDays: 90, healthDay });
  return overview.evidence.find((item) => item.id === evidenceId) ?? null;
};
export const careEvidenceScopeForId = async (owner: ClientOwnershipContext, evidenceIds: string[], healthDay: string) => {
  const overview = await getCareOverview(owner, { periodDays: 90, healthDay });
  const byId = new Map(overview.evidence.map((item) => [item.id, item]));
  const resolved = evidenceIds.map((id) => byId.get(id));
  return resolved.some((item) => !item) ? null : resolved as CareEvidence[];
};
