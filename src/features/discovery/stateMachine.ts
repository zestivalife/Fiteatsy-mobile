import type { DiscoveryEvent, DiscoveryFlow, DiscoverySession } from './types';

export type DiscoveryMachineState =
  | { status: 'idle' }
  | { status: 'active'; session: DiscoverySession }
  | { status: 'paused'; session: DiscoverySession; reason: 'anchor-unavailable' | 'route-mismatch' | 'app-inactive' | 'keyboard-visible' }
  | { status: 'completed'; flowId: string }
  | { status: 'skipped'; flowId: string };

export type DiscoveryMachineAction =
  | { type: 'START'; flowId: string; mode: DiscoverySession['mode']; stepIndex?: number }
  | { type: 'EVENT'; flow: DiscoveryFlow; event: DiscoveryEvent }
  | { type: 'PAUSE'; reason: 'anchor-unavailable' | 'route-mismatch' | 'app-inactive' | 'keyboard-visible' }
  | { type: 'RESUME' }
  | { type: 'SKIP' }
  | { type: 'STOP' };

const eventCompletesStep = (flow: DiscoveryFlow, session: DiscoverySession, event: DiscoveryEvent) => {
  const step = flow.steps[session.stepIndex];
  if (!step) return false;
  if (step.completion.type === 'target-press') return event.name === 'target-press' && event.anchorId === step.anchorId;
  if (step.completion.type === 'route-visible') return event.name === 'route-visible' && event.routeName === step.completion.routeName;
  return event.name === step.completion.eventName;
};

export const discoveryMachineReducer = (
  state: DiscoveryMachineState,
  action: DiscoveryMachineAction
): DiscoveryMachineState => {
  if (action.type === 'START') return {
    status: 'active',
    session: { flowId: action.flowId, stepIndex: action.stepIndex ?? 0, mode: action.mode }
  };
  if (action.type === 'STOP') return { status: 'idle' };
  if (action.type === 'SKIP' && (state.status === 'active' || state.status === 'paused')) {
    return { status: 'skipped', flowId: state.session.flowId };
  }
  if (action.type === 'PAUSE' && state.status === 'active') return { status: 'paused', session: state.session, reason: action.reason };
  if (action.type === 'RESUME' && state.status === 'paused') return { status: 'active', session: state.session };
  if (action.type !== 'EVENT' || state.status !== 'active' || action.flow.id !== state.session.flowId) return state;
  if (!eventCompletesStep(action.flow, state.session, action.event)) return state;
  const nextIndex = state.session.stepIndex + 1;
  if (nextIndex >= action.flow.steps.length) return { status: 'completed', flowId: state.session.flowId };
  return { status: 'active', session: { ...state.session, stepIndex: nextIndex } };
};
