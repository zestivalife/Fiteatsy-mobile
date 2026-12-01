import { DISCOVERY_MAX_EXPOSURE_DAYS } from './featureFlag';
import type { DiscoveryFlow, DiscoveryProgress } from './types';

export const localDayKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const canStartAutomatically = (
  flow: DiscoveryFlow,
  progress: DiscoveryProgress | null,
  dayKey: string,
  automaticSessionAlreadyStartedToday: boolean
) => {
  if (!flow.enabled || automaticSessionAlreadyStartedToday) return false;
  if (!progress) return true;
  if (progress.flowVersion !== flow.version) return true;
  if (progress.completedAt) return false;
  if (progress.skippedOnDay === dayKey) return false;
  if (progress.exposureDays.includes(dayKey)) return false;
  return progress.exposureDays.length < DISCOVERY_MAX_EXPOSURE_DAYS;
};

export const chooseAutomaticFlow = (
  flows: readonly DiscoveryFlow[],
  progressByFlow: Readonly<Record<string, DiscoveryProgress | null>>,
  dayKey: string,
  sessionAlreadyStarted: boolean
) => [...flows]
  .sort((left, right) => right.priority - left.priority)
  .find((flow) => canStartAutomatically(flow, progressByFlow[flow.id] ?? null, dayKey, sessionAlreadyStarted)) ?? null;
