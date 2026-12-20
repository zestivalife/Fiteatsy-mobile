import { apiFetch, ApiClientError } from './apiClient';
import { nutritionDate } from '../utils/nutritionDate';
import { getActiveExternalNutritionExperience } from './externalNutritionExperience';
import { Platform } from 'react-native';

const TRANSIENT_NUTRITION_STATUSES = new Set([502, 503, 504]);

const nutritionFetch = async <T>(path: string, init?: RequestInit): Promise<T> => {
  try {
    return await apiFetch<T>(path, init);
  } catch (error) {
    const retryable = (init?.method == null || init.method === 'GET')
      && error instanceof ApiClientError
      && error.status != null
      && TRANSIENT_NUTRITION_STATUSES.has(error.status);

    if (__DEV__) {
      console.warn('[NutritionRuntime] request failed', {
        path,
        method: init?.method ?? 'GET',
        code: error instanceof ApiClientError ? error.code : 'UNKNOWN',
        status: error instanceof ApiClientError ? error.status : undefined,
        retryable
      });
    }

    if (!retryable) throw error;
    return apiFetch<T>(path, init);
  }
};

export type NutritionOption = {
  id?: string;
  slot: number;
  meal: string;
  clientTitle?: string | null;
  portion: string;
  humanServingSummary?: string | null;
  approxKcal: number | null;
  proteinGrams: number | null;
  carbsGrams?: number | null;
  fatGrams?: number | null;
  fibreGrams?: number | null;
  recommendationReason?: string | null;
  rankingReasons?: string[];
  components?: Array<{
    id?: string;
    name?: string;
    componentName?: string;
    foodDisplayNameSnapshot?: string | null;
    serving?: string;
    servingDisplayNameSnapshot?: string | null;
    householdLabel?: string | null;
    quantity?: number | null;
    quantityUnit?: string;
    grams?: number | null;
    canonicalGrams?: number | null;
    millilitres?: number | null;
  }>;
  publishedOptionHash?: string | null;
};

export type NutritionMeal = {
  key: string;
  label: string;
  window: string;
  options: NutritionOption[];
  state: 'PENDING' | 'CONSUMED_APPROVED' | 'CONSUMED_OUT_OF_PLAN' | 'SKIPPED';
  consumedAtISO: string | null;
  consumed: Record<string, unknown> | null;
  selectedOptionId: string | null;
};

export type NutritionExperience = {
  delivery?: { source: 'FITEATSY_NATIVE' | 'EXTERNAL_CONSULTANT'; readOnly: boolean; publicationId?: string };
  plan: {
    id: string;
    templateVersion: string;
    planStatus: string;
    publishedAtISO: string | null;
  };
  version: {
    id: string;
    versionNumber: number;
    content: {
      nutritionSnapshot: { programmeName: string };
      dailyTargets: {
        calories: number | null;
        protein: number | null;
        carbohydrates: number | null;
        fat: number | null;
        fibre: number | null;
        hydration: number | null;
      };
      supplementsAndClinicalNotes: Array<{ note: string }>;
    };
  };
  meals: NutritionMeal[];
  totals: { calories: number; protein: number; carbs: number; fat: number; fibre: number };
  remaining: {
    calories: number | null;
    protein: number | null;
    carbs: number | null;
    fat: number | null;
    fibre: number | null;
  };
  water: { litres: number; targetLitres: number | null; dailyWaterMl?: number; hydrationTargetMl?: number | null; remainingHydrationMl?: number | null };
  mealCount: number;
  mealsFollowed: number;
  outOfPlanCount: number;
  skippedCount: number;
  pendingCount: number;
  plannedVsActual: { calories: { planned: number | null; actual: number }; mealsFollowed: { planned: number; actual: number }; outOfPlan: number; skipped: number };
  mealStates: Array<{ mealHeadId: string; mealHeadName: string; scheduledTime: string; status: NutritionMeal['state']; loggedEventId: string | null; loggedOptionId: string | null; loggedFood: string | null; timestamp: string | null }>;
  adherence: { percent: number; label: string };
  nutritionScore: number;
  selectedDate: string;
  consultantNote: string | null;
};

const isTechnicalMealName = (value: string, mealKey: string) => {
  const canonical = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const canonicalKey = mealKey.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return canonical === canonicalKey
    || /^(EARLY_MORNING|BREAKFAST|MID_MORNING|LUNCH|EVENING_SNACK|DINNER|BEDTIME)$/.test(canonical);
};

const normalisePublishedOption = (option: NutritionOption, mealKey: string, platform: typeof Platform.OS): NutritionOption => {
  const isAndroid = platform === 'android';
  const components = option.components?.map(component => {
    const quantityServing = component.quantity != null && component.quantityUnit
      ? `${component.quantity} ${component.quantityUnit}`
      : undefined;
    return {
      ...component,
      name: component.name?.trim()
        || (isAndroid ? component.foodDisplayNameSnapshot?.trim() : '')
        || component.componentName?.trim()
        || undefined,
      serving: component.serving?.trim()
        || (isAndroid ? component.servingDisplayNameSnapshot?.trim() : '')
        || component.householdLabel?.trim()
        || quantityServing,
      grams: component.grams ?? component.canonicalGrams ?? null,
    };
  });
  const componentTitle = components?.map(component => component.name).filter(Boolean).join(' + ') ?? '';
  const componentServing = components?.map(component => component.serving).filter(Boolean).join(' · ') ?? '';
  const prescribedTitle = isAndroid && option.clientTitle?.trim() ? option.clientTitle : '';
  const prescribedServing = isAndroid && option.humanServingSummary?.trim() ? option.humanServingSummary : '';
  return {
    ...option,
    meal: isTechnicalMealName(option.meal, mealKey)
      ? (prescribedTitle || componentTitle || 'Food name unavailable')
      : option.meal,
    portion: !option.portion?.trim() || option.portion === 'Not reported'
      ? (prescribedServing || componentServing || 'Not reported')
      : option.portion,
    components,
  };
};

export const normalisePublishedNutritionExperience = (response: NutritionExperience, platform: typeof Platform.OS = Platform.OS): NutritionExperience => ({
  ...response,
  meals: response.meals.map(meal => ({
    ...meal,
    options: meal.options.map(option => normalisePublishedOption(option, meal.key, platform)),
  })),
});

export const getNutritionExperience = async (date?: string) => {
  const canonicalDate = date ?? nutritionDate();
  let response: NutritionExperience;
  try {
    response = await nutritionFetch<NutritionExperience>(`/v1/platform/nutrition-experience?date=${encodeURIComponent(canonicalDate)}`);
  } catch (error) {
    const noCanonicalPlan = error instanceof ApiClientError && error.code === 'NOT_FOUND'
      && (error.serverCode === 'DIET_PLAN_NOT_FOUND' || error.serverCode === 'FEATURE_DISABLED');
    if (!noCanonicalPlan) throw error;
    response = await getActiveExternalNutritionExperience(canonicalDate);
  }
  if (!response?.plan?.id || !response?.version?.id || !Array.isArray(response.meals) || !response.version.content?.nutritionSnapshot) {
    throw new ApiClientError('VALIDATION_ERROR', 'The published nutrition plan response is malformed.');
  }
  return normalisePublishedNutritionExperience({ ...response, selectedDate: response.selectedDate || canonicalDate });
};

export const getNutritionPattern = (endDate?: string) =>
  nutritionFetch<{
    periodDays: number;
    planAdherencePercent: number | null;
    outOfPlanMeals: number;
    skippedMeals: number;
    waterTargetDays: number | null;
    targetRangeDays: { protein: number | null; fibre: number | null; water: number | null };
    startDate: string;
    endDate: string;
    dailyAdherence: Array<{ date: string; adherencePercent: number | null }>;
    whatWorked: string[];
    harderThisWeek: string[];
    nextFocus: string[];
    eatingPattern: string[];
    insights: string[];
  }>(`/v1/platform/nutrition-experience/pattern${endDate ? `?endDate=${encodeURIComponent(endDate)}` : ''}`);

export const logNutritionEvent = (payload: {
  planId: string;
  versionId: string;
  mealKey: string;
  state: NutritionMeal['state'];
  optionId?: string | null;
  mealName?: string | null;
  calories?: number | null;
  proteinGrams?: number | null;
  carbsGrams?: number | null;
  fatGrams?: number | null;
  fibreGrams?: number | null;
  consumedAtISO?: string | null;
}) =>
  apiFetch<NutritionExperience>('/v1/platform/nutrition-experience/event', {
    method: 'POST',
    body: JSON.stringify(payload),
  }).then((response) => Platform.OS === 'android'
    ? normalisePublishedNutritionExperience(response, 'android')
    : response);

export const logWater = (payload: { planId: string; versionId: string; waterMl: number }) =>
  apiFetch<NutritionExperience>('/v1/platform/nutrition-experience/water', {
    method: 'POST',
    body: JSON.stringify(payload),
  }).then((response) => Platform.OS === 'android'
    ? normalisePublishedNutritionExperience(response, 'android')
    : response);

export type NutritionRecommendationMode = 'approved' | 'outside_plan' | 'general';

export type NutritionRecommendationItem = {
  id?: string;
  mealName: string;
  portion: string;
  approxKcal: number | null;
  proteinGrams: number | null;
  carbsGrams: number | null;
  fatGrams: number | null;
  fibreGrams: number | null;
  cuisineTags: string[];
  matchClassification?: 'best_match' | 'good_match' | 'acceptable' | 'outside_target';
  sourceType: 'published_plan' | 'published_reviewed_guidance';
  sourceLabel: string;
  recommendationMode: NutritionRecommendationMode;
  nutritionRationale: string | null;
  rankingScore: number;
  slot: number;
};

export type NutritionRecommendationResponse = {
  recommendations: NutritionRecommendationItem[];
  guidanceStatus: 'available' | 'preparing';
  selectedDate: string;
  mealKey: string;
  mealLabel: string;
  mealWindow: string;
  context: {
    planId: string;
    versionId: string;
    consumedCal: number;
    consumedProtein: number;
    remainingCal: number | null;
    remainingProtein: number | null;
    remainingCarbs: number | null;
    remainingFat: number | null;
    remainingFibre: number | null;
  };
};

export const getWhatCanIEatNow = (mealKey?: string, date?: string) =>
  nutritionFetch<NutritionRecommendationResponse>(`/v1/platform/nutrition-experience/recommendations/what-can-i-eat-now?${new URLSearchParams({
    ...(mealKey ? { mealKey } : {}),
    ...(date ? { date } : {}),
  } as Record<string, string>).toString()}`);

export const getEatingOutSuggestions = (params: { mealKey?: string; date?: string; cuisine: string }) =>
  nutritionFetch<NutritionRecommendationResponse>(`/v1/platform/nutrition-experience/recommendations/eating-out?${new URLSearchParams({
    ...(params.mealKey ? { mealKey: params.mealKey } : {}),
    ...(params.date ? { date: params.date } : {}),
    cuisine: params.cuisine,
  } as Record<string, string>).toString()}`);

export const getCravingSuggestions = (params: { mealKey?: string; date?: string; craving: string }) =>
  nutritionFetch<NutritionRecommendationResponse>(`/v1/platform/nutrition-experience/recommendations/craving?${new URLSearchParams({
    ...(params.mealKey ? { mealKey: params.mealKey } : {}),
    ...(params.date ? { date: params.date } : {}),
    craving: params.craving,
  } as Record<string, string>).toString()}`);
