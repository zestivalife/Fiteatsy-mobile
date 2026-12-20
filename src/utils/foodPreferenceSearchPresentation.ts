export type FoodPreferenceSearchFailure = 'UNAVAILABLE' | 'FAILED';

export type FoodPreferenceSearchPresentation = {
  state: 'INITIAL' | 'SEARCHING' | 'RESULTS' | 'NO_RESULTS' | 'UNAVAILABLE' | 'FAILED';
  message: string | null;
  retryLabel: string | null;
};

/**
 * This maps already-known catalogue request state to truthful UI copy only.
 * It neither queries nor filters the canonical catalogue.
 */
export const foodPreferenceSearchPresentation = ({
  query,
  loading,
  itemCount,
  failure,
}: {
  query: string;
  loading: boolean;
  itemCount: number;
  failure: FoodPreferenceSearchFailure | null;
}): FoodPreferenceSearchPresentation => {
  if (loading) {
    return { state: 'SEARCHING', message: 'Searching verified foods…', retryLabel: null };
  }
  if (failure === 'UNAVAILABLE') {
    return {
      state: 'UNAVAILABLE',
      message: 'Food search is temporarily unavailable. Try again, or skip this optional step and update preferences later from Profile.',
      retryLabel: 'Try search again',
    };
  }
  if (failure === 'FAILED') {
    return {
      state: 'FAILED',
      message: 'Food search could not be completed. Try again, or skip this optional step and update preferences later from Profile.',
      retryLabel: 'Try search again',
    };
  }
  if (itemCount > 0) {
    return { state: 'RESULTS', message: null, retryLabel: null };
  }
  if (!query.trim()) {
    return { state: 'INITIAL', message: 'Start typing to search verified foods.', retryLabel: null };
  }
  return { state: 'NO_RESULTS', message: 'No matching verified foods found.', retryLabel: null };
};
