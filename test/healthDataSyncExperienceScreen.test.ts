import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Platform } from 'react-native';

const mockRequestAccess = jest.fn();
const mockHealthConnectProviderAvailability = jest.fn();

jest.mock('@expo/vector-icons/Ionicons', () => 'Icon');
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null), setItem: jest.fn().mockResolvedValue(undefined)
}));
jest.mock('../src/components/Screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => require('react').createElement(require('react-native').View, null, children)
}));
jest.mock('../src/components/AppBackButton', () => ({
  AppBackButton: () => require('react').createElement(require('react-native').Text, null, 'Back')
}));
jest.mock('../src/hooks/useHealthConnectProviderAvailability', () => ({
  useHealthConnectProviderAvailability: () => mockHealthConnectProviderAvailability()
}));
jest.mock('../src/state/AppContext', () => ({ useAppContext: () => ({
  themeMode: 'dark', onboarding: null, setOnboarding: jest.fn(), setWearableSetupCompleted: jest.fn()
}) }));

beforeEach(() => {
  mockHealthConnectProviderAvailability.mockReturnValue({
    availability: 'NOT_APPLICABLE', permissionState: 'UNKNOWN', checkedAtISO: null, refresh: jest.fn()
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});
jest.mock('../src/services/canonicalHealthSyncCoordinator', () => ({ useCanonicalHealthSyncCoordinator: () => ({
  providerState: 'CONNECTED', providerLabel: 'Connected', sourceName: 'Apple Health', localHydrated: true,
  uploadState: 'SYNCED', availableMetricCount: 2, pendingUploadCount: 0, message: null,
  lifecycle: { lastHealthReadAtISO: '2026-11-13T08:00:00Z', lastSavedAtISO: '2026-11-13T08:00:00Z', lastUploadedAtISO: '2026-11-13T08:00:00Z', lastFullySyncedAtISO: '2026-11-13T08:00:00Z' },
  aggregates: [],
  metrics: [
    { supported: true, queryState: 'DATA_AVAILABLE', localRecordCount: 1, observation: { metricType: 'steps', value: 3200, unit: 'count', measuredAtISO: '2026-11-13T08:00:00Z', sourceMetadata: { sourceApplication: 'iPhone' } }, definition: { metricKey: 'steps', displayName: 'Steps', backendCanonicalType: 'steps' } },
    { supported: true, queryState: 'DATA_AVAILABLE', localRecordCount: 1, observation: { metricType: 'distance', value: 2.5, unit: 'km', measuredAtISO: '2026-11-13T09:00:00Z', sourceMetadata: { sourceApplication: 'Apple Watch' } }, definition: { metricKey: 'distance', displayName: 'Distance', backendCanonicalType: 'distance' } }
  ],
  activity: [], syncLocalMetrics: jest.fn(), requestAccess: mockRequestAccess, markPermissionReviewStarted: jest.fn()
}) }));

test('the HealthData route mounts the accepted dedicated connected-health experience on the canonical coordinator', () => {
  const { HealthDataScreen } = require('../src/screens/sync/HealthDataScreen');
  const screen = render(React.createElement(HealthDataScreen, {
    navigation: { goBack: jest.fn(), reset: jest.fn() }, route: { params: { entryContext: 'HOME' } }
  }));

  expect(screen.getByText('Health Data')).toBeTruthy();
  expect(screen.getByText('Live data available from Apple Health')).toBeTruthy();
  expect(screen.getByText('Read-only data from this iPhone')).toBeTruthy();
  for (const removed of ['Personal activity goals', 'Health parameters', 'Mindfulness', 'Detailed Health Data', 'Tap the star to add favourites', 'Activity', 'Sleep', 'Heart', 'Recovery', 'Body']) {
    expect(screen.queryByText(removed)).toBeNull();
  }
  expect(screen.queryByText('ACTIVITY')).toBeNull();
  expect(screen.getByText('Steps')).toBeTruthy();
  expect(screen.getByText('Distance')).toBeTruthy();
  expect(screen.getByText('3,200 count')).toBeTruthy();
  expect(screen.getByText('2.5 km')).toBeTruthy();
  expect(screen.getAllByText('12:00 AM – Now')).toHaveLength(2);
  expect(screen.getByText('Source: iPhone')).toBeTruthy();
  expect(screen.getByText('Source: Apple Watch')).toBeTruthy();
  expect(screen.getAllByText('available locally')).toHaveLength(2);
  expect(screen.queryByText('synced')).toBeNull();
  expect(screen.getByText('Sync')).toBeTruthy();
  expect(screen.getByText('Refresh Health Data')).toBeTruthy();
  expect(screen.queryByText('Some health signals are available')).toBeNull();
  expect(screen.queryByText('Sync Now')).toBeNull();
  expect(screen.queryByText('Sync Activity')).toBeNull();

  fireEvent.press(screen.getByLabelText('Sync with Apple Health'));
  expect(mockRequestAccess).toHaveBeenCalledTimes(1);
});

test('Android retains Health Connect provenance internally without rendering raw source package identifiers on metric cards', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  mockHealthConnectProviderAvailability.mockReturnValue({
    availability: 'AVAILABLE', permissionState: 'GRANTED', checkedAtISO: null, refresh: jest.fn()
  });
  const { HealthDataScreen } = require('../src/screens/sync/HealthDataScreen');
  const screen = render(React.createElement(HealthDataScreen, {
    navigation: { goBack: jest.fn(), reset: jest.fn() }, route: { params: { entryContext: 'HOME' } }
  }));

  expect(screen.getByText('Steps')).toBeTruthy();
  expect(screen.getByText('3,200 count')).toBeTruthy();
  expect(screen.queryByText('Source: iPhone')).toBeNull();
  expect(screen.queryByText('Source: Apple Watch')).toBeNull();
});
