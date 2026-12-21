import fs from 'node:fs';
import path from 'node:path';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(), multiGet: jest.fn(), multiSet: jest.fn(), multiRemove: jest.fn()
}));
jest.mock('@react-native-community/netinfo', () => ({ addEventListener: jest.fn(() => () => {}), fetch: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY', getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn()
}), { virtual: true });
jest.mock('expo-background-task', () => ({
  registerTaskAsync: jest.fn(), unregisterTaskAsync: jest.fn(), BackgroundTaskResult: { Success: 'Success', Failed: 'Failed' }
}), { virtual: true });
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn(), isTaskDefined: jest.fn(() => false), isTaskRegisteredAsync: jest.fn() }), { virtual: true });
jest.mock('../src/state/AppContext', () => ({ useAppContext: jest.fn() }));
jest.mock('../src/services/apiClient', () => ({
  ApiClientError: class ApiClientError extends Error {}, apiFetch: jest.fn(), postJson: jest.fn(), apiBaseUrl: 'https://example.test'
}));

import { canPrepareHealthStorageAfterDashboard } from '../src/services/canonicalHealthSyncCoordinator';

const root = path.resolve(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

afterAll(() => {
  jest.resetModules();
  jest.unmock('expo-secure-store');
  jest.unmock('@react-native-async-storage/async-storage');
  jest.unmock('@react-native-community/netinfo');
  jest.unmock('expo-background-task');
  jest.unmock('expo-task-manager');
  jest.unmock('../src/state/AppContext');
  jest.unmock('../src/services/apiClient');
});

describe('health startup storage boundary', () => {
  const scope = 'account:client:apple-health';

  test('does not begin preparation until the active authenticated dashboard scope is ready', () => {
    expect(canPrepareHealthStorageAfterDashboard({
      dashboardReadyScope: scope,
      localScope: scope,
      appState: 'active'
    })).toBe(true);
    expect(canPrepareHealthStorageAfterDashboard({
      dashboardReadyScope: null,
      localScope: scope,
      appState: 'active'
    })).toBe(false);
    expect(canPrepareHealthStorageAfterDashboard({
      dashboardReadyScope: scope,
      localScope: 'account:another:apple-health',
      appState: 'active'
    })).toBe(false);
    expect(canPrepareHealthStorageAfterDashboard({
      dashboardReadyScope: scope,
      localScope: scope,
      appState: 'background'
    })).toBe(false);
  });

  test('uses one post-dashboard path for the implicated startup mutations', () => {
    const coordinator = read('src/services/canonicalHealthSyncCoordinator.ts');
    const preparation = coordinator.slice(
      coordinator.indexOf('const prepareStorageWhenIdle'),
      coordinator.indexOf('const syncLocalMetrics = useCallback')
    );
    expect(preparation).toContain('await migrateLegacyHealthInstallationId()');
    expect(preparation).toContain('await prepareLocalHealthStorage(scope)');
    expect(preparation).toContain('await performApprovedStaleHealthQueueCleanup(scope)');
    expect(coordinator).not.toContain('void migrateLegacyHealthInstallationId();');
    expect(read('src/screens/home/HomeScreen.tsx')).toContain('health.markHealthDashboardReady?.()');
  });

  test('defers snapshot persistence until preparation succeeds without crossing account scopes', () => {
    const coordinator = read('src/services/canonicalHealthSyncCoordinator.ts');
    const hydration = coordinator.slice(
      coordinator.indexOf('Promise.all(['),
      coordinator.indexOf('useEffect(() => {\n    if (!localHydrated || !localScope)')
    );
    expect(hydration).not.toContain('performApprovedStaleHealthQueueCleanup');
    expect(coordinator).toContain('if (!storageReady || storageReadyScope.current !== localScope || !localScope || !canonicalIntelligence) return;');
    expect(coordinator).toContain('dashboardReadyScope.current = null;');
    expect(coordinator).toContain('void persistLocalCanonicalHealthSnapshot(localScope, canonicalIntelligence).catch');
  });

  test('preserves the existing automatic sync handoff after preparation', () => {
    const coordinator = read('src/services/canonicalHealthSyncCoordinator.ts');
    const automaticSync = coordinator.slice(
      coordinator.indexOf('useEffect(()=>{\n    if(!localHydrated||!storageReady'),
      coordinator.indexOf('const subscription = AppState.addEventListener')
    );
    expect(automaticSync).toContain('if (pending.pending) void syncLocalMetrics(pending.options);');
    expect(automaticSync).toContain('else void syncLocalMetrics({liveOnly:true});');
  });
});
