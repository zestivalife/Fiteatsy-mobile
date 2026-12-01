import { canStartAutomatically, chooseAutomaticFlow, localDayKey } from '../src/features/discovery/scheduler';
import type { DiscoveryFlow, DiscoveryProgress } from '../src/features/discovery/types';

const flow = (id: string, priority = 1): DiscoveryFlow => ({ id, priority, version: 1, enabled: true, steps: [] });
const progress = (patch: Partial<DiscoveryProgress> = {}): DiscoveryProgress => ({
  accountId: 'account-a', flowId: 'flow-a', flowVersion: 1, exposureDays: [], completedStepIds: [],
  completedAt: null, skippedOnDay: null, updatedAt: '2026-11-30T00:00:00.000Z', ...patch
});

describe('discovery scheduler', () => {
  it('uses the device-local calendar day', () => {
    expect(localDayKey(new Date(2026, 10, 30, 23, 59))).toBe('2026-11-30');
  });

  it('allows only one automatic exposure per day and at most three exposure days', () => {
    expect(canStartAutomatically(flow('flow-a'), progress(), '2026-11-30', false)).toBe(true);
    expect(canStartAutomatically(flow('flow-a'), progress(), '2026-11-30', true)).toBe(false);
    expect(canStartAutomatically(flow('flow-a'), progress({ exposureDays: ['2026-11-30'] }), '2026-11-30', false)).toBe(false);
    expect(canStartAutomatically(flow('flow-a'), progress({ exposureDays: ['2026-11-27', '2026-11-28', '2026-11-29'] }), '2026-11-30', false)).toBe(false);
  });

  it('honours completion and skip-for-today while preserving future eligibility', () => {
    expect(canStartAutomatically(flow('flow-a'), progress({ completedAt: '2026-11-29T00:00:00Z' }), '2026-11-30', false)).toBe(false);
    expect(canStartAutomatically(flow('flow-a'), progress({ skippedOnDay: '2026-11-30' }), '2026-11-30', false)).toBe(false);
    expect(canStartAutomatically(flow('flow-a'), progress({ skippedOnDay: '2026-11-29' }), '2026-11-30', false)).toBe(true);
  });

  it('chooses the highest-priority eligible flow', () => {
    expect(chooseAutomaticFlow([flow('low', 1), flow('high', 10)], {}, '2026-11-30', false)?.id).toBe('high');
  });

  it('does not select disabled, completed, same-day exposed or retired flows', () => {
    const disabled = { ...flow('disabled', 50), enabled: false };
    const retired = progress({ flowId: 'retired', exposureDays: ['2026-11-27', '2026-11-28', '2026-11-29'] });
    const sameDay = progress({ flowId: 'same-day', exposureDays: ['2026-11-30'] });
    expect(chooseAutomaticFlow(
      [disabled, flow('retired', 40), flow('same-day', 30)],
      { retired, 'same-day': sameDay },
      '2026-11-30',
      false
    )).toBeNull();
  });

  it('selects at most one flow under concurrent evaluations once the session gate is raised', () => {
    const flows = [flow('first', 2), flow('second', 1)];
    expect(chooseAutomaticFlow(flows, {}, '2026-11-30', false)?.id).toBe('first');
    expect(chooseAutomaticFlow(flows, {}, '2026-11-30', true)).toBeNull();
  });
});
