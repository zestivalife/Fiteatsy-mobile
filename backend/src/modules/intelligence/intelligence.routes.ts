import { Router } from 'express';
import { z } from 'zod';
import {
  checkinSchema,
  computePss10Assessment,
  generateOnePriority,
  generateTrackerAnalysis,
  getRandomizedPss10Questions,
  pssAssessmentSchema,
  trackerAnalysisSchema
} from './intelligence.service.js';
import {
  generateActionPlan,
  generateCrossReferenceInsights,
  generateNuetraChat,
  generateNuetraSummary,
  generateParameterInsight,
  generateTrackerImprovement,
  generateTrackerMetricCoaching
} from './nuetra.service.js';
import { getAuthenticatedAccount, requireAuthenticatedAccount } from '../auth/auth.middleware.js';
import { addHealthEvent, getCareCaseByClientId } from '../platform/platform.store.js';
import { ClientOwnershipContext } from '../platform/platform.types.js';
import {
  HealthScoreType,
  listHealthScoreHistory,
  listLatestHealthScores
} from './health-scores.repository.js';
import { calculateCanonicalHealthScores as calculateHealthScores } from './canonical-health-calculation-engine.js';
import { ingestHealthObservations } from '../health/health-observations.repository.js';
import { getReport } from '../reports/reports.store.js';
import { listHealthObservationsForCalculation } from '../health/health-observations.repository.js';
import { buildHealthIntelligenceV1 } from './health-intelligence-projection.js';
import { calculatePersistedCandidateStarOrb, calculatePersistedStarOrb, candidateValidationEnabled } from './star-orb-candidate.service.js';
import { getMindComposite, upsertMindComposite } from './mind-composite.service.js';
import { projectRecoveryTrendDays, projectRecoveryTrendScores, registrationHealthDayFor } from './recovery-trend-eligibility.js';

export const intelligenceRouter = Router();

const mindCheckInQuery=z.object({healthDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),timezone:z.string().min(1).max(100)});
const mindAnswers=z.object({emotionalFeeling:z.union([z.literal(0),z.literal(25),z.literal(50),z.literal(75),z.literal(100)]),emotionalBalance:z.union([z.literal(0),z.literal(25),z.literal(50),z.literal(75),z.literal(100)]),mentalEnergy:z.union([z.literal(0),z.literal(25),z.literal(50),z.literal(75),z.literal(100)]),concentration:z.union([z.literal(0),z.literal(25),z.literal(50),z.literal(75),z.literal(100)])});

intelligenceRouter.get('/mind-check-in',requireAuthenticatedAccount,async(req,res)=>{
  const account=getAuthenticatedAccount(req);const parsed=mindCheckInQuery.safeParse(req.query);
  if(!parsed.success)return res.status(400).json({error:'INVALID_MIND_CHECK_IN_QUERY',details:parsed.error.flatten()});
  return res.status(200).json({item:await getMindComposite(account.accountId,account.client.id,parsed.data.healthDay)});
});
intelligenceRouter.put('/mind-check-in',requireAuthenticatedAccount,async(req,res)=>{
  const account=getAuthenticatedAccount(req);const query=mindCheckInQuery.safeParse(req.query);const body=z.object({answers:mindAnswers}).safeParse(req.body);
  if(!query.success)return res.status(400).json({error:'INVALID_MIND_CHECK_IN',details:query.error.flatten()});
  if(!body.success)return res.status(400).json({error:'INVALID_MIND_CHECK_IN',details:body.error.flatten()});
  const item=await upsertMindComposite(account.accountId,account.client.id,query.data.healthDay,query.data.timezone,body.data.answers,account.client.tenantId);
  return res.status(200).json({item});
});

const currentOwner = (account: ReturnType<typeof getAuthenticatedAccount>): ClientOwnershipContext => ({
  accountId: account.accountId,
  clientId: account.client.id
});

intelligenceRouter.get('/v1', requireAuthenticatedAccount, async (req, res) => {
  const owner = currentOwner(getAuthenticatedAccount(req));
  const parsed = z.object({ healthDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error:'HEALTH_DAY_REQUIRED', details:parsed.error.flatten() });
  const observations = await listHealthObservationsForCalculation(owner);
  return res.status(200).json(buildHealthIntelligenceV1(observations, parsed.data.healthDay));
});

intelligenceRouter.get('/candidate-validation', requireAuthenticatedAccount, async (req, res) => {
  if (!candidateValidationEnabled()) return res.status(404).json({ error:'NOT_FOUND' });
  const account = getAuthenticatedAccount(req);
  if (account.authProvider !== 'fiteatsy') return res.status(403).json({ error:'CLIENT_SESSION_REQUIRED' });
  const parsed = z.object({
    healthDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timezone:z.string().min(1).max(100)
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({error:'INVALID_CANDIDATE_QUERY',details:parsed.error.flatten()});
  try {
    const result = await calculatePersistedCandidateStarOrb(account.accountId, parsed.data.healthDay, {
      tenantId:account.client.tenantId,timezone:parsed.data.timezone
    });
    const registrationHealthDay = registrationHealthDayFor(account.user.createdAtISO, parsed.data.timezone);
    return res.status(200).json({
      ...result,
      recoveryTrendStartHealthDay: registrationHealthDay,
      recoveryTrend: projectRecoveryTrendDays(result.days, registrationHealthDay)
    });
  } catch (error) {
    return res.status(error instanceof RangeError ? 400 : 409).json({
      error:'CANDIDATE_CALCULATION_UNAVAILABLE',
      message:error instanceof Error ? error.message : 'Candidate calculation unavailable.'
    });
  }
});

intelligenceRouter.get('/star-orb', requireAuthenticatedAccount, async (req, res) => {
  const account = getAuthenticatedAccount(req);
  if (account.authProvider !== 'fiteatsy') return res.status(403).json({ error:'CLIENT_SESSION_REQUIRED' });
  const parsed = z.object({
    healthDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timezone:z.string().min(1).max(100)
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({error:'INVALID_STAR_ORB_QUERY',details:parsed.error.flatten()});
  try {
    const starOrb=await calculatePersistedStarOrb(account.accountId, parsed.data.healthDay, {
      tenantId:account.client.tenantId,timezone:parsed.data.timezone
    });
    const mindComposite=await getMindComposite(account.accountId,account.client.id,parsed.data.healthDay);
    const registrationHealthDay = registrationHealthDayFor(account.user.createdAtISO, parsed.data.timezone);
    return res.status(200).json({
      ...starOrb,
      mindComposite,
      recoveryTrendStartHealthDay: registrationHealthDay,
      recoveryTrend: projectRecoveryTrendDays(starOrb.days, registrationHealthDay)
    });
  } catch (error) {
    return res.status(error instanceof RangeError ? 400 : 409).json({
      error:'STAR_ORB_CALCULATION_UNAVAILABLE',
      message:error instanceof Error ? error.message : 'Star Orb calculation unavailable.'
    });
  }
});

const toScoreDto = (score: Awaited<ReturnType<typeof listLatestHealthScores>>[number], fiteatsyClientId: string) => ({
  id: score.id,
  fiteatsyClientId,
  scoreType: score.scoreType,
  scoreValue: score.scoreValue,
  scoreStatus: score.scoreStatus,
  confidence: score.confidence,
  inputSummary: score.inputSummary,
  calculatedAtISO: score.calculatedAtISO,
  calculationVersion: score.calculationVersion,
  healthDay: score.healthDay
});

const getScoreValue = (scores: Awaited<ReturnType<typeof listLatestHealthScores>>, scoreType: HealthScoreType) =>
  scores.find((score) => score.scoreType === scoreType)?.scoreValue ?? null;

const getAggregateConfidence = (scores: Awaited<ReturnType<typeof listLatestHealthScores>>) => {
  const calculated = scores.filter((score) => score.scoreStatus === 'calculated');
  if (calculated.length === 0) return 0;
  return Number((calculated.reduce((sum, score) => sum + score.confidence, 0) / calculated.length).toFixed(4));
};

const reportParameterSchema = z.object({
  name: z.string().min(1),
  value: z.number(),
  unit: z.string().min(1),
  status: z.enum(['low', 'high', 'normal', 'critical']),
  referenceRange: z.string().min(1),
  category: z.string().optional()
});

const summarySchema = z.object({
  userName: z.string().optional(),
  reportId: z.string().min(1)
});

const parameterInsightSchema = z.object({
  reportId: z.string().min(1),
  paramName: z.string().min(1)
});

const actionPlanSchema = z.object({
  reportId: z.string().min(1)
});

const crossInsightsSchema = z.object({
  reportId: z.string().min(1),
  checkInHistory: z.array(
    z.object({
      mood: z.number().min(1).max(5),
      energy: z.number().min(1).max(5),
      sleep: z.number().min(1).max(5)
    })
  )
});

const chatSchema = z.object({
  userMessage: z.string().min(1),
  conversationHistory: z.array(
    z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string().min(1)
    })
  ),
  reportId: z.string().min(1)
});

const trackerImprovementSchema = z.object({
  tab: z.enum(['health', 'wellness']),
  rangeMode: z.enum(['7D', '30D']),
  dayLabel: z.string().min(2),
  compareYesterday: z.boolean(),
  metrics: z.array(
    z.object({
      metricKey: z.string().min(2),
      metricTitle: z.string().min(2),
      unit: z.string().min(1),
      values: z.array(z.number()).min(5).max(90),
      compareValues: z.array(z.number()).optional()
    })
  ).min(1).max(8),
  context: z
    .object({
      steps: z.number().optional(),
      calories: z.number().optional(),
      distanceKm: z.number().optional(),
      stressLevel: z.number().optional(),
      sleepQuality: z.number().optional(),
      hydration: z.number().optional(),
      wellnessScore: z.number().optional()
    })
    .optional()
});

const toReportParameter = (
  parameter: NonNullable<NonNullable<Awaited<ReturnType<typeof getReport>>>['analysis']>['parameters'][number]
) =>
  reportParameterSchema.parse({
    name: parameter.name,
    value: parameter.value,
    unit: parameter.unit,
    status: parameter.status,
    referenceRange: parameter.referenceRange,
    category: parameter.category
  });

const loadOwnedReportParameters = async (reportId: string, owner: ClientOwnershipContext) => {
  const report = await getReport(reportId, { userId: owner.accountId, clientId: owner.clientId });
  if (!report || report.userId !== owner.accountId || report.clientId !== owner.clientId) {
    return { status: 404 as const, error: { error: 'REPORT_NOT_FOUND', message: 'Report not found.' } };
  }
  if (!report.analysis?.parameters?.length) {
    return { status: 409 as const, error: { error: 'ANALYSIS_NOT_READY', message: 'Report analysis is not ready.' } };
  }
  return { status: 200 as const, parameters: report.analysis.parameters.map(toReportParameter) };
};

intelligenceRouter.get('/scores', requireAuthenticatedAccount, async (req, res) => {
  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  let scores = await listLatestHealthScores(owner);
  if (scores.length === 0) {
    scores = await calculateHealthScores(owner);
  }
  return res.status(200).json({
    total: scores.length,
    items: scores.map((score) => toScoreDto(score, account.client.fiteatsyClientId))
  });
});

intelligenceRouter.get('/scores/history', requireAuthenticatedAccount, async (req, res) => {
  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const scoreType =
    typeof req.query.scoreType === 'string' &&
    ['energy_balance', 'body_support', 'nourishment', 'recovery', 'physical_wellness_index', 'active_performance', 'stress_resilience', 'nutrition', 'clinical', 'activity', 'sleep', 'calm', 'mind', 'overall','stress_recovery','cycle','health_intelligence'].includes(req.query.scoreType)
      ? (req.query.scoreType as HealthScoreType)
      : undefined;
  const items = await listHealthScoreHistory(owner, { scoreType, limit, offset });
  const scoreDtos = items.map((score) => toScoreDto(score, account.client.fiteatsyClientId));
  const timezone = typeof req.query.timezone === 'string' && req.query.timezone.length <= 100
    ? req.query.timezone
    : null;
  const registrationHealthDay = timezone
    ? registrationHealthDayFor(account.user.createdAtISO, timezone)
    : null;
  const recoveryTrendItems = scoreDtos.filter((score) => score.scoreType === 'recovery');
  return res.status(200).json({
    total: items.length,
    limit,
    offset,
    items: scoreDtos,
    recoveryTrendStartHealthDay: registrationHealthDay,
    recoveryTrendItems: projectRecoveryTrendScores(recoveryTrendItems, registrationHealthDay)
  });
});

intelligenceRouter.get('/summary', requireAuthenticatedAccount, async (req, res) => {
  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  let scores = await listLatestHealthScores(owner);
  if (scores.length === 0) {
    scores = await calculateHealthScores(owner);
  }
  return res.status(200).json({
    // HS-23: supporting insight only until a new canonical methodology is approved.
    energyBalanceScore: null,
    bodySupportScore: null,
    nourishmentScore: getScoreValue(scores, 'nourishment'),
    recoveryScore: getScoreValue(scores, 'recovery'),
    physicalWellnessIndex: getScoreValue(scores, 'physical_wellness_index'),
    activePerformanceScore: getScoreValue(scores, 'active_performance'),
    stressResilienceScore: getScoreValue(scores, 'stress_resilience'),
    nutritionScore: getScoreValue(scores, 'nutrition'),
    clinicalScore: getScoreValue(scores, 'clinical'),
    activityScore: getScoreValue(scores, 'activity'),
    sleepScore: getScoreValue(scores, 'sleep'),
    calmScore: getScoreValue(scores, 'calm'),
    overallScore: getScoreValue(scores, 'overall'),
    healthIntelligenceScore: getScoreValue(scores, 'health_intelligence'),
    stressRecoveryFrameworkScore: getScoreValue(scores, 'stress_recovery'),
    cycleScore: getScoreValue(scores, 'cycle'),
    confidence: getAggregateConfidence(scores),
    status: scores.some((score) => score.scoreStatus === 'calculated') ? 'calculated' : 'insufficient_data',
    calculatedAtISO: scores[0]?.calculatedAtISO ?? null
  });
});

intelligenceRouter.get('/stress/questions', requireAuthenticatedAccount, (req, res) => {
  getAuthenticatedAccount(req);
  const count = Math.max(4, Math.min(10, Number(req.query.count || 4)));
  return res.status(200).json({
    scale: 'PSS-10',
    items: getRandomizedPss10Questions(count)
  });
});

intelligenceRouter.post('/stress/assessments', requireAuthenticatedAccount, async (req, res) => {
  const account = getAuthenticatedAccount(req);
  const owner = currentOwner(account);
  const parsed = pssAssessmentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  try {
    const result = computePss10Assessment(parsed.data);
    await ingestHealthObservations(owner, [{
      metricType: 'stress_score',
      value: result.stressPercent,
      unit: 'percent',
      measuredAtISO: result.calculatedAtISO,
      sourceProvider: 'pss10',
      sourceRecordId: result.scale,
      syncKey: `pss10:${owner.clientId}:${result.calculatedAtISO}`,
      qualityStatus: 'accepted',
    }]);
    const careCase = await getCareCaseByClientId(owner.clientId);
    if (careCase) {
      await addHealthEvent({
        careCaseId: careCase.id,
        userId: owner.accountId,
        type: 'stress_assessment_completed',
        summary: `PSS-10 completed with ${result.stressBand} stress load.`,
        payload: { scale: result.scale, answers: parsed.data.answers, result },
        replayKey: `stress-assessment:${owner.clientId}:${result.calculatedAtISO}`,
        eventTimeISO: result.calculatedAtISO,
      });
    }
    const scores = await calculateHealthScores(owner);
    return res.status(200).json({
      ...result,
      persisted: true,
      intelligence: {
        recalculated: true,
        scores: scores.map((score) => ({
          scoreType: score.scoreType,
          scoreValue: score.scoreValue,
          scoreStatus: score.scoreStatus,
          confidence: score.confidence,
          calculatedAtISO: score.calculatedAtISO,
        })),
      },
    });
  } catch (error) {
    return res.status(400).json({ error: 'INVALID_PSS_INPUT', message: error instanceof Error ? error.message : 'Invalid stress assessment.' });
  }
});

intelligenceRouter.post('/priority', requireAuthenticatedAccount, (req, res) => {
  getAuthenticatedAccount(req);
  const parsed = checkinSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const response = generateOnePriority(parsed.data);
  return res.json(response);
});

intelligenceRouter.post('/tracker-analysis', requireAuthenticatedAccount, async (req, res) => {
  getAuthenticatedAccount(req);
  const parsed = trackerAnalysisSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const response = generateTrackerAnalysis(parsed.data);

  try {
    const ai = await generateTrackerMetricCoaching(parsed.data, {
      trend: response.trend,
      score: response.score,
      latest: response.latest,
      average: response.average,
      deltaFromPrevious: response.deltaFromPrevious,
      compareDelta: response.compareDelta
    });

    return res.json({
      ...response,
      summary: ai.summary,
      suggestions: ai.suggestions,
      model: ai.model
    });
  } catch (error) {
    console.error('tracker analysis ai error', error);
    return res.json(response);
  }
});

intelligenceRouter.post('/tracker-improvement', requireAuthenticatedAccount, async (req, res) => {
  getAuthenticatedAccount(req);
  const parsed = trackerImprovementSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  try {
    const response = await generateTrackerImprovement(parsed.data);
    return res.json(response);
  } catch (error) {
    console.error('tracker improvement error', error);
    return res.status(500).json({ error: 'failed_to_generate_tracker_improvement' });
  }
});

intelligenceRouter.post('/reports/summary', requireAuthenticatedAccount, async (req, res) => {
  const owner = currentOwner(getAuthenticatedAccount(req));
  const parsed = summarySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  try {
    const owned = await loadOwnedReportParameters(parsed.data.reportId, owner);
    if (owned.status !== 200) return res.status(owned.status).json(owned.error);
    const summary = await generateNuetraSummary(owned.parameters, parsed.data.userName);
    return res.json({ summary });
  } catch (error) {
    console.error('summary error', error);
    return res.status(500).json({ error: 'failed_to_generate_summary' });
  }
});

intelligenceRouter.post('/reports/parameter-insight', requireAuthenticatedAccount, async (req, res) => {
  const owner = currentOwner(getAuthenticatedAccount(req));
  const parsed = parameterInsightSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  try {
    const owned = await loadOwnedReportParameters(parsed.data.reportId, owner);
    if (owned.status !== 200) return res.status(owned.status).json(owned.error);
    const parameter = owned.parameters.find((item) => item.name === parsed.data.paramName);
    if (!parameter) {
      return res.status(404).json({ error: 'PARAMETER_NOT_FOUND', message: 'Parameter not found in this report.' });
    }
    const insight = await generateParameterInsight(
      parameter.name,
      parameter.value,
      parameter.unit,
      parameter.status,
      parameter.referenceRange
    );

    return res.json({ insight });
  } catch (error) {
    console.error('parameter insight error', error);
    return res.status(500).json({ error: 'failed_to_generate_parameter_insight' });
  }
});

intelligenceRouter.post('/reports/action-plan', requireAuthenticatedAccount, async (req, res) => {
  const owner = currentOwner(getAuthenticatedAccount(req));
  const parsed = actionPlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  try {
    const owned = await loadOwnedReportParameters(parsed.data.reportId, owner);
    if (owned.status !== 200) return res.status(owned.status).json(owned.error);
    const actions = await generateActionPlan(owned.parameters.filter((parameter) => parameter.status !== 'normal'));
    return res.json({ actions });
  } catch (error) {
    console.error('action plan error', error);
    return res.status(500).json({ error: 'failed_to_generate_action_plan' });
  }
});

intelligenceRouter.post('/reports/cross-insights', requireAuthenticatedAccount, async (req, res) => {
  const owner = currentOwner(getAuthenticatedAccount(req));
  const parsed = crossInsightsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  try {
    const owned = await loadOwnedReportParameters(parsed.data.reportId, owner);
    if (owned.status !== 200) return res.status(owned.status).json(owned.error);
    const insights = await generateCrossReferenceInsights(
      owned.parameters.filter((parameter) => parameter.status !== 'normal'),
      parsed.data.checkInHistory
    );
    return res.json({ insights });
  } catch (error) {
    console.error('cross insights error', error);
    return res.status(500).json({ error: 'failed_to_generate_cross_insights' });
  }
});

intelligenceRouter.post('/reports/chat', requireAuthenticatedAccount, async (req, res) => {
  const owner = currentOwner(getAuthenticatedAccount(req));
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  try {
    const owned = await loadOwnedReportParameters(parsed.data.reportId, owner);
    if (owned.status !== 200) return res.status(owned.status).json(owned.error);
    const response = await generateNuetraChat(
      parsed.data.userMessage,
      parsed.data.conversationHistory,
      owned.parameters
    );

    return res.json({ response });
  } catch (error) {
    console.error('nuetra chat error', error);
    return res.status(500).json({ error: 'failed_to_generate_chat_response' });
  }
});
