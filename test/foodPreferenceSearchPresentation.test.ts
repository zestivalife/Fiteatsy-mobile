import { foodPreferenceSearchPresentation } from '../src/utils/foodPreferenceSearchPresentation';

describe('Food Preferences catalogue search presentation', () => {
  it('distinguishes initial, searching, results and no-match states without changing catalogue results', () => {
    expect(foodPreferenceSearchPresentation({ query: '', loading: false, itemCount: 0, failure: null })).toMatchObject({
      state: 'INITIAL', message: 'Start typing to search verified foods.'
    });
    expect(foodPreferenceSearchPresentation({ query: 'poha', loading: true, itemCount: 0, failure: null })).toMatchObject({
      state: 'SEARCHING', message: 'Searching verified foods…'
    });
    expect(foodPreferenceSearchPresentation({ query: 'poha', loading: false, itemCount: 2, failure: null })).toMatchObject({
      state: 'RESULTS', message: null
    });
    expect(foodPreferenceSearchPresentation({ query: 'unknown food', loading: false, itemCount: 0, failure: null })).toMatchObject({
      state: 'NO_RESULTS', message: 'No matching verified foods found.'
    });
  });

  it('never represents a failed catalogue request as an empty search and keeps retry explicit', () => {
    expect(foodPreferenceSearchPresentation({ query: 'poha', loading: false, itemCount: 0, failure: 'UNAVAILABLE' })).toMatchObject({
      state: 'UNAVAILABLE', retryLabel: 'Try search again'
    });
    expect(foodPreferenceSearchPresentation({ query: 'poha', loading: false, itemCount: 0, failure: 'FAILED' })).toMatchObject({
      state: 'FAILED', retryLabel: 'Try search again'
    });
  });
});
