import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Keyboard, StyleSheet, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ThemeMode } from '../../types';
import { CircularCoachMarkOverlay } from './CircularCoachMarkOverlay';
import type { DiscoveryAnchorHandle } from './DiscoveryAnchor';
import { DISCOVERY_ENGINE_ENABLED, DISCOVERY_MEASUREMENT_ATTEMPTS, DISCOVERY_MEASUREMENT_DELAY_MS } from './featureFlag';
import { discoveryFlows, getDiscoveryFlow } from './registry';
import { chooseAutomaticFlow, localDayKey } from './scheduler';
import { claimAutomaticDiscoverySession, createDiscoveryProgress, readDiscoveryProgress, recordExposureDay, recordFlowCompletion, recordSkippedDay, recordStepCompletion, writeDiscoveryProgress } from './progressStore';
import { discoveryMachineReducer } from './stateMachine';
import type { AnchorRect, DiscoveryAnalyticsEvent, DiscoveryEvent, DiscoveryProgress } from './types';

type DiscoveryContextValue = {
  registerAnchor: (anchorId: string, anchor: DiscoveryAnchorHandle | null) => void;
  emit: (event: DiscoveryEvent) => void;
  replay: (flowId: string) => void;
};

const DiscoveryContext = createContext<DiscoveryContextValue | null>(null);
const unavailableDiscoveryContext: DiscoveryContextValue = {
  registerAnchor: () => undefined,
  emit: () => undefined,
  replay: () => undefined
};
const delay = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

type Props = {
  accountId: string | null;
  activeRouteName: string | null;
  themeMode: ThemeMode;
  onAnalyticsEvent?: (event: DiscoveryAnalyticsEvent) => void;
  children: React.ReactNode;
};

export const DiscoveryProvider = ({ accountId, activeRouteName, themeMode, onAnalyticsEvent, children }: Props) => {
  const [machine, dispatch] = useReducer(discoveryMachineReducer, { status: 'idle' });
  const [measuredTarget, setMeasuredTarget] = useState<{ stepId: string; rect: AnchorRect } | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const viewport = useWindowDimensions();
  const anchors = useRef(new Map<string, DiscoveryAnchorHandle>());
  const progress = useRef<Record<string, DiscoveryProgress | null>>({});
  const accountGeneration = useRef(0);
  const exposureRecordedForSession = useRef(false);

  const activeSession = machine.status === 'active' || machine.status === 'paused' ? machine.session : null;
  const activeFlow = activeSession ? getDiscoveryFlow(activeSession.flowId) : null;
  const activeStep = activeFlow?.steps[activeSession?.stepIndex ?? -1] ?? null;
  const target = measuredTarget && measuredTarget.stepId === activeStep?.id ? measuredTarget.rect : null;

  const registerAnchor = useCallback((anchorId: string, anchor: DiscoveryAnchorHandle | null) => {
    if (anchor) anchors.current.set(anchorId, anchor);
    else anchors.current.delete(anchorId);
  }, []);

  const persistProgress = useCallback(async (next: DiscoveryProgress) => {
    progress.current[next.flowId] = next;
    try {
      await writeDiscoveryProgress(next);
    } catch {
      // Discovery persistence must never block or crash the host feature.
    }
  }, []);

  const emit = useCallback((event: DiscoveryEvent) => {
    if (!activeFlow || !activeSession || !activeStep || machine.status !== 'active') return;
    const matchesTarget = activeStep.completion.type === 'target-press'
      && event.name === 'target-press'
      && event.anchorId === activeStep.anchorId;
    const matchesRoute = activeStep.completion.type === 'route-visible'
      && event.name === 'route-visible'
      && event.routeName === activeStep.completion.routeName;
    const matchesEvent = activeStep.completion.type === 'event' && event.name === activeStep.completion.eventName;
    if (!matchesTarget && !matchesRoute && !matchesEvent) return;
    if (accountId) {
      const now = new Date().toISOString();
      const current = progress.current[activeFlow.id] ?? createDiscoveryProgress(accountId, activeFlow, now);
      const withStep = recordStepCompletion(current, activeStep.id, now);
      const next = activeSession.stepIndex + 1 >= activeFlow.steps.length ? recordFlowCompletion(withStep, now) : withStep;
      void persistProgress(next);
      onAnalyticsEvent?.({ name: 'step_completed', flowId: activeFlow.id, stepId: activeStep.id, mode: activeSession.mode });
      if (next.completedAt) onAnalyticsEvent?.({ name: 'session_completed', flowId: activeFlow.id, mode: activeSession.mode });
    }
    dispatch({ type: 'EVENT', flow: activeFlow, event });
  }, [accountId, activeFlow, activeSession, activeStep, machine.status, onAnalyticsEvent, persistProgress]);

  const replay = useCallback((flowId: string) => {
    if (!DISCOVERY_ENGINE_ENABLED || !getDiscoveryFlow(flowId)) return;
    exposureRecordedForSession.current = true;
    dispatch({ type: 'START', flowId, mode: 'manual' });
    onAnalyticsEvent?.({ name: 'session_started', flowId, mode: 'manual' });
  }, [onAnalyticsEvent]);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => mounted && setReduceMotion(enabled));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setAppIsActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);

  useEffect(() => {
    accountGeneration.current += 1;
    const generation = accountGeneration.current;
    setMeasuredTarget(null);
    dispatch({ type: 'STOP' });
    progress.current = {};
    exposureRecordedForSession.current = false;
    if (!DISCOVERY_ENGINE_ENABLED || !accountId) return;
    void (async () => {
      try {
        const loaded = await Promise.all(discoveryFlows.map(async (flow) => [flow.id, await readDiscoveryProgress(accountId, flow)] as const));
        if (generation !== accountGeneration.current) return;
        progress.current = Object.fromEntries(loaded);
        const dayKey = localDayKey(new Date());
        const selected = chooseAutomaticFlow(discoveryFlows, progress.current, dayKey, false);
        if (!selected) return;
        const claimed = await claimAutomaticDiscoverySession(accountId, dayKey, new Date().toISOString());
        if (generation === accountGeneration.current && claimed) {
          const completed = progress.current[selected.id]?.completedStepIds ?? [];
          const firstIncomplete = selected.steps.findIndex((step) => !completed.includes(step.id));
          exposureRecordedForSession.current = false;
          dispatch({ type: 'START', flowId: selected.id, mode: 'automatic', stepIndex: Math.max(0, firstIncomplete) });
          onAnalyticsEvent?.({ name: 'session_started', flowId: selected.id, mode: 'automatic' });
        }
      } catch {
        // Feature discovery fails closed without affecting application startup.
      }
    })();
  }, [accountId, onAnalyticsEvent, persistProgress]);

  useEffect(() => {
    if (activeRouteName) emit({ name: 'route-visible', routeName: activeRouteName });
  }, [activeRouteName, emit]);

  useEffect(() => {
    let cancelled = false;
    if (!activeStep || machine.status === 'completed' || machine.status === 'skipped') {
      setMeasuredTarget(null);
      return;
    }
    if (!appIsActive || keyboardVisible) {
      setMeasuredTarget(null);
      if (machine.status === 'active') dispatch({ type: 'PAUSE', reason: keyboardVisible ? 'keyboard-visible' : 'app-inactive' });
      return;
    }
    if (activeRouteName !== activeStep.routeName) {
      setMeasuredTarget(null);
      if (machine.status === 'active') dispatch({ type: 'PAUSE', reason: 'route-mismatch' });
      return;
    }
    setMeasuredTarget(null);
    void (async () => {
      for (let attempt = 0; attempt < DISCOVERY_MEASUREMENT_ATTEMPTS && !cancelled; attempt += 1) {
        try {
          const measured = await anchors.current.get(activeStep.anchorId)?.measure();
          if (measured && !cancelled) {
            setMeasuredTarget({ stepId: activeStep.id, rect: measured });
            if (activeSession?.mode === 'automatic' && accountId && activeFlow && !exposureRecordedForSession.current) {
              const now = new Date().toISOString();
              const current = progress.current[activeFlow.id] ?? createDiscoveryProgress(accountId, activeFlow, now);
              exposureRecordedForSession.current = true;
              void persistProgress(recordExposureDay(current, localDayKey(new Date()), now));
            }
            if (machine.status === 'paused') dispatch({ type: 'RESUME' });
            return;
          }
        } catch {
          // Transient layout changes are retried below.
        }
        await delay(DISCOVERY_MEASUREMENT_DELAY_MS);
      }
      if (!cancelled) {
        setMeasuredTarget(null);
        if (machine.status === 'active') dispatch({ type: 'PAUSE', reason: 'anchor-unavailable' });
        onAnalyticsEvent?.({ name: 'anchor_unavailable', flowId: activeFlow?.id ?? 'unknown', stepId: activeStep.id, mode: activeSession?.mode });
      }
    })();
    return () => { cancelled = true; };
  }, [accountId, activeFlow, activeRouteName, activeSession?.mode, activeStep, appIsActive, keyboardVisible, machine.status, onAnalyticsEvent, persistProgress, viewport.height, viewport.width]);

  const skip = useCallback(() => {
    if (!accountId || !activeFlow) return;
    const now = new Date().toISOString();
    const current = progress.current[activeFlow.id] ?? createDiscoveryProgress(accountId, activeFlow, now);
    void persistProgress(recordSkippedDay(current, localDayKey(new Date()), now));
    onAnalyticsEvent?.({ name: 'session_skipped', flowId: activeFlow.id, mode: activeSession?.mode });
    dispatch({ type: 'SKIP' });
    setMeasuredTarget(null);
  }, [accountId, activeFlow, activeSession?.mode, onAnalyticsEvent, persistProgress]);

  const value = useMemo<DiscoveryContextValue>(() => ({ registerAnchor, emit, replay }), [emit, registerAnchor, replay]);
  return (
    <DiscoveryContext.Provider value={value}>
      {children}
      <SafeAreaProvider pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <CircularCoachMarkOverlay
          visible={machine.status === 'active' && Boolean(target)}
          target={target}
          step={activeStep}
          themeMode={themeMode}
          reduceMotion={reduceMotion}
          onSkip={skip}
        />
      </SafeAreaProvider>
    </DiscoveryContext.Provider>
  );
};

export const useDiscovery = () => {
  const context = useContext(DiscoveryContext);
  return context ?? unavailableDiscoveryContext;
};
