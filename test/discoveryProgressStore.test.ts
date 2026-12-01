jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createDiscoveryProgress,
  claimAutomaticDiscoverySession,
  discoveryProgressKey,
  readDiscoveryDailySession,
  readDiscoveryProgress,
  recordExposureDay,
  recordFlowCompletion,
  recordSkippedDay,
  recordStepCompletion,
  writeDiscoveryProgress
} from '../src/features/discovery/progressStore';
import type { DiscoveryFlow } from '../src/features/discovery/types';

const flow: DiscoveryFlow = {
  id: 'flow-a', version: 1, priority: 1, enabled: true,
  steps: [{ id: 'step-a', anchorId: 'anchor-a', routeName: 'Journey', title: 'Title', body: 'Body', completion: { type: 'target-press' } }]
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('discovery progress persistence', () => {
  it('persists restart progress per account without leaking across accounts', async () => {
    const initial = createDiscoveryProgress('account-a', flow, '2026-11-30T08:00:00.000Z');
    const exposed = recordExposureDay(initial, '2026-11-30', '2026-11-30T08:00:01.000Z');
    await writeDiscoveryProgress(exposed);
    expect(await readDiscoveryProgress('account-a', flow)).toEqual(exposed);
    expect(await readDiscoveryProgress('account-b', flow)).toBeNull();
  });

  it('records skip, step completion and flow completion idempotently', () => {
    const initial = createDiscoveryProgress('account-a', flow, '2026-11-30T08:00:00.000Z');
    const skipped = recordSkippedDay(initial, '2026-11-30', '2026-11-30T08:01:00.000Z');
    const stepped = recordStepCompletion(recordStepCompletion(skipped, 'step-a', '2026-11-30T08:02:00.000Z'), 'step-a', '2026-11-30T08:03:00.000Z');
    const completed = recordFlowCompletion(stepped, '2026-11-30T08:04:00.000Z');
    expect(completed.skippedOnDay).toBe('2026-11-30');
    expect(completed.completedStepIds).toEqual(['step-a']);
    expect(completed.completedAt).toBe('2026-11-30T08:04:00.000Z');
  });

  it('fails closed for malformed, mismatched and obsolete persisted records', async () => {
    await AsyncStorage.setItem(discoveryProgressKey('account-a', flow.id), '{not-json');
    expect(await readDiscoveryProgress('account-a', flow)).toBeNull();
    await AsyncStorage.setItem(discoveryProgressKey('account-a', flow.id), JSON.stringify({ accountId: 'account-b', flowId: flow.id }));
    expect(await readDiscoveryProgress('account-a', flow)).toBeNull();
    const obsolete = { ...createDiscoveryProgress('account-a', flow, '2026-11-30T08:00:00.000Z'), flowVersion: 0 };
    await AsyncStorage.setItem(discoveryProgressKey('account-a', flow.id), JSON.stringify(obsolete));
    expect(await readDiscoveryProgress('account-a', flow)).toBeNull();
  });

  it('durably claims at most one automatic session per account and local day', async () => {
    const claims = await Promise.all([
      claimAutomaticDiscoverySession('account-a', '2026-11-30', '2026-11-30T08:00:00.000Z'),
      claimAutomaticDiscoverySession('account-a', '2026-11-30', '2026-11-30T08:00:01.000Z'),
      claimAutomaticDiscoverySession('account-a', '2026-11-30', '2026-11-30T08:00:02.000Z')
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await readDiscoveryDailySession('account-a')).toEqual({
      accountId: 'account-a',
      localDay: '2026-11-30',
      startedAt: '2026-11-30T08:00:00.000Z'
    });
    expect(await claimAutomaticDiscoverySession('account-a', '2026-12-01', '2026-12-01T08:00:00.000Z')).toBe(true);
    expect(await claimAutomaticDiscoverySession('account-b', '2026-11-30', '2026-11-30T08:00:00.000Z')).toBe(true);
  });
});
