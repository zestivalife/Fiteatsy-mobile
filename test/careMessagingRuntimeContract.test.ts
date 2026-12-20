jest.mock('../src/services/apiClient', () => ({
  ApiClientError: class ApiClientError extends Error {},
  apiFetch: jest.fn()
}));

import { apiFetch } from '../src/services/apiClient';
import { getCareMessages } from '../src/services/careService';
import { notifyCareProjectionChanged, subscribeToCareProjectionChanges } from '../src/services/careRefreshEvents';

const mockApiFetch = apiFetch as jest.Mock;

describe('Care messaging runtime contract', () => {
  beforeEach(() => mockApiFetch.mockReset());

  test('requests a bounded, cursor-based message page without changing the connection identity', async () => {
    mockApiFetch.mockResolvedValue({ messages: [], page: { limit: 30, has_more: false, next_cursor: null } });

    await getCareMessages('01234567-89ab-4cde-8f01-23456789abcd', {
      limit: 30,
      before: '11111111-2222-4333-8444-555555555555'
    });

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/care/messages/01234567-89ab-4cde-8f01-23456789abcd?limit=30&before=11111111-2222-4333-8444-555555555555'
    );
  });

  test('notifies active Care projections after an acknowledged source mutation and supports unsubscribe', () => {
    const received = jest.fn();
    const unsubscribe = subscribeToCareProjectionChanges(received);

    notifyCareProjectionChanged();
    expect(received).toHaveBeenCalledTimes(1);

    unsubscribe();
    notifyCareProjectionChanged();
    expect(received).toHaveBeenCalledTimes(1);
  });
});
