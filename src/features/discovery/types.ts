export type DiscoveryFlowId = string;
export type DiscoveryStepId = string;
export type DiscoveryAnchorId = string;

export type DiscoveryCompletion =
  | { type: 'target-press' }
  | { type: 'route-visible'; routeName: string }
  | { type: 'event'; eventName: string };

export type DiscoveryStep = {
  id: DiscoveryStepId;
  anchorId: DiscoveryAnchorId;
  routeName: string;
  title: string;
  body: string;
  completion: DiscoveryCompletion;
};

export type DiscoveryFlow = {
  id: DiscoveryFlowId;
  version: number;
  priority: number;
  enabled: boolean;
  steps: readonly DiscoveryStep[];
};

export type DiscoveryProgress = {
  accountId: string;
  flowId: DiscoveryFlowId;
  flowVersion: number;
  exposureDays: string[];
  completedStepIds: string[];
  completedAt: string | null;
  skippedOnDay: string | null;
  updatedAt: string;
};

export type DiscoveryDailySession = {
  accountId: string;
  localDay: string;
  startedAt: string;
};

export type DiscoverySession = {
  flowId: DiscoveryFlowId;
  stepIndex: number;
  mode: 'automatic' | 'manual';
};

export type AnchorRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type DiscoveryEvent = {
  name: string;
  routeName?: string;
  anchorId?: string;
};

export type DiscoveryAnalyticsEvent = {
  name: 'session_started' | 'step_completed' | 'session_completed' | 'session_skipped' | 'anchor_unavailable';
  flowId: string;
  stepId?: string;
  mode?: 'automatic' | 'manual';
};
