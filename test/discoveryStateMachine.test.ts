import { discoveryMachineReducer } from '../src/features/discovery/stateMachine';
import type { DiscoveryFlow } from '../src/features/discovery/types';

const flow: DiscoveryFlow = {
  id: 'flow', version: 1, priority: 1, enabled: true,
  steps: [
    { id: 'one', anchorId: 'anchor.one', routeName: 'Main', title: 'One', body: 'One', completion: { type: 'target-press' } },
    { id: 'two', anchorId: 'anchor.two', routeName: 'Main', title: 'Two', body: 'Two', completion: { type: 'route-visible', routeName: 'Nutrition' } }
  ]
};

describe('discovery state machine', () => {
  it('advances only from actual configured interactions', () => {
    const started = discoveryMachineReducer({ status: 'idle' }, { type: 'START', flowId: flow.id, mode: 'automatic' });
    const ignored = discoveryMachineReducer(started, { type: 'EVENT', flow, event: { name: 'target-press', anchorId: 'wrong' } });
    expect(ignored).toEqual(started);
    const second = discoveryMachineReducer(started, { type: 'EVENT', flow, event: { name: 'target-press', anchorId: 'anchor.one' } });
    expect(second).toMatchObject({ status: 'active', session: { stepIndex: 1 } });
    const completed = discoveryMachineReducer(second, { type: 'EVENT', flow, event: { name: 'route-visible', routeName: 'Nutrition' } });
    expect(completed).toEqual({ status: 'completed', flowId: flow.id });
  });

  it('pauses, resumes and skips without completing the flow', () => {
    const started = discoveryMachineReducer({ status: 'idle' }, { type: 'START', flowId: flow.id, mode: 'automatic' });
    const paused = discoveryMachineReducer(started, { type: 'PAUSE', reason: 'anchor-unavailable' });
    expect(paused).toMatchObject({ status: 'paused', reason: 'anchor-unavailable' });
    expect(discoveryMachineReducer(paused, { type: 'RESUME' })).toMatchObject({ status: 'active' });
    expect(discoveryMachineReducer(paused, { type: 'SKIP' })).toEqual({ status: 'skipped', flowId: flow.id });
  });

  it('resumes at the first incomplete step supplied by persisted progress', () => {
    const resumed = discoveryMachineReducer(
      { status: 'idle' },
      { type: 'START', flowId: flow.id, mode: 'automatic', stepIndex: 1 }
    );
    expect(resumed).toMatchObject({ status: 'active', session: { stepIndex: 1 } });
  });

  it('pauses cleanly for navigation interruption and app backgrounding', () => {
    const started = discoveryMachineReducer({ status: 'idle' }, { type: 'START', flowId: flow.id, mode: 'automatic' });
    expect(discoveryMachineReducer(started, { type: 'PAUSE', reason: 'route-mismatch' }))
      .toMatchObject({ status: 'paused', reason: 'route-mismatch' });
    expect(discoveryMachineReducer(started, { type: 'PAUSE', reason: 'app-inactive' }))
      .toMatchObject({ status: 'paused', reason: 'app-inactive' });
  });
});
