jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('../src/services/apiClient', () => ({
  ApiClientError: class ApiClientError extends Error {},
  apiFetch: jest.fn(),
}));
jest.mock('../src/services/externalConsultantService', () => ({
  listExternalConsultants: jest.fn(),
  getExternalDietPlans: jest.fn(),
}));

import { apiFetch } from '../src/services/apiClient';
import {
  logNutritionEvent,
  logWater,
  normalisePublishedNutritionExperience,
  type NutritionExperience,
} from '../src/services/nutritionExperienceService';

const response = (): NutritionExperience => ({
  plan: { id: 'plan-1', templateVersion: '1', planStatus: 'PUBLISHED', publishedAtISO: null },
  version: { id: 'version-1', versionNumber: 1, content: {
    nutritionSnapshot: { programmeName: 'Plan' },
    dailyTargets: { calories: null, protein: null, carbohydrates: null, fat: null, fibre: null, hydration: null },
    supplementsAndClinicalNotes: [],
  } },
  meals: [{
    key: 'LUNCH', label: 'Lunch', window: '13:00–14:00', state: 'PENDING', consumedAtISO: null,
    consumed: null, selectedOptionId: 'lunch-1', options: [{
      id: 'lunch-1', slot: 1, meal: 'LUNCH', clientTitle: 'Peanut butter + Low-fat buttermilk',
      portion: 'Not reported', humanServingSummary: '1 portion', approxKcal: 303.7, proteinGrams: 13.1,
      carbsGrams: 36.4, fatGrams: 16.3, fibreGrams: 4.9,
      components: [{ id: 'food-1', foodDisplayNameSnapshot: 'Peanut butter', servingDisplayNameSnapshot: '2 tbsp', grams: 32 }],
    }],
  }],
  totals: { calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 },
  remaining: { calories: null, protein: null, carbs: null, fat: null, fibre: null },
  water: { litres: 0, targetLitres: null }, mealCount: 1, mealsFollowed: 0, outOfPlanCount: 0,
  skippedCount: 0, pendingCount: 1, plannedVsActual: { calories: { planned: null, actual: 0 }, mealsFollowed: { planned: 1, actual: 0 }, outOfPlan: 0, skipped: 0 },
  mealStates: [], adherence: { percent: 0, label: 'Not tracked' }, nutritionScore: 0, selectedDate: '2026-12-14', consultantNote: null,
});

describe('Android primary nutrition presentation', () => {
  it('uses authoritative client-facing titles, servings and component snapshots without changing option identity or nutrition', () => {
    const original = response();
    const option = normalisePublishedNutritionExperience(original, 'android').meals[0].options[0];

    expect(option).toMatchObject({
      id: 'lunch-1', meal: 'Peanut butter + Low-fat buttermilk', portion: '1 portion',
      approxKcal: 303.7, proteinGrams: 13.1, carbsGrams: 36.4, fatGrams: 16.3, fibreGrams: 4.9,
      components: [{ id: 'food-1', name: 'Peanut butter', serving: '2 tbsp', grams: 32 }],
    });
  });

  it('normalises authoritative Android mutation responses before the Nutrition screen receives them', async () => {
    (apiFetch as jest.Mock).mockResolvedValue(response());

    const afterMeal = await logNutritionEvent({
      planId: 'plan-1', versionId: 'version-1', mealKey: 'LUNCH', state: 'CONSUMED_APPROVED', optionId: 'lunch-1',
    });
    const afterWater = await logWater({ planId: 'plan-1', versionId: 'version-1', waterMl: 250 });

    expect(afterMeal.meals[0].options[0].meal).toBe('Peanut butter + Low-fat buttermilk');
    expect(afterWater.meals[0].options[0].components?.[0]).toMatchObject({ name: 'Peanut butter', serving: '2 tbsp' });
  });

  it('keeps genuinely unavailable title and serving fields truthful', () => {
    const unavailable = response();
    unavailable.meals[0].options[0] = {
      ...unavailable.meals[0].options[0], clientTitle: '   ', humanServingSummary: '   ', components: [{}],
    };
    const option = normalisePublishedNutritionExperience(unavailable, 'android').meals[0].options[0];

    expect(option.meal).toBe('Food name unavailable');
    expect(option.portion).toBe('Not reported');
    expect(option.components?.[0].name).toBeUndefined();
    expect(option.components?.[0].serving).toBeUndefined();
  });
});
