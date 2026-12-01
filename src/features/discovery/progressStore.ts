import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DiscoveryFlow, DiscoveryProgress } from './types';

const PREFIX = 'fiteatsy.discovery.v1';
const encode = (value: string) => encodeURIComponent(value);
export const discoveryProgressKey = (accountId: string, flowId: string) => `${PREFIX}:${encode(accountId)}:${encode(flowId)}`;

export const createDiscoveryProgress = (accountId: string, flow: DiscoveryFlow, now: string): DiscoveryProgress => ({
  accountId,
  flowId: flow.id,
  flowVersion: flow.version,
  exposureDays: [],
  completedStepIds: [],
  completedAt: null,
  skippedOnDay: null,
  updatedAt: now
});

const isProgress = (value: unknown): value is DiscoveryProgress => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<DiscoveryProgress>;
  return typeof candidate.accountId === 'string'
    && typeof candidate.flowId === 'string'
    && typeof candidate.flowVersion === 'number'
    && Array.isArray(candidate.exposureDays)
    && candidate.exposureDays.every((day) => typeof day === 'string')
    && Array.isArray(candidate.completedStepIds)
    && candidate.completedStepIds.every((step) => typeof step === 'string')
    && (candidate.completedAt === null || typeof candidate.completedAt === 'string')
    && (candidate.skippedOnDay === null || typeof candidate.skippedOnDay === 'string')
    && typeof candidate.updatedAt === 'string';
};

export const readDiscoveryProgress = async (accountId: string, flow: DiscoveryFlow) => {
  try {
    const raw = await AsyncStorage.getItem(discoveryProgressKey(accountId, flow.id));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isProgress(parsed) || parsed.accountId !== accountId || parsed.flowId !== flow.id) return null;
    return parsed.flowVersion === flow.version ? parsed : null;
  } catch {
    return null;
  }
};

export const writeDiscoveryProgress = (progress: DiscoveryProgress) =>
  AsyncStorage.setItem(discoveryProgressKey(progress.accountId, progress.flowId), JSON.stringify(progress));

export const recordExposureDay = (progress: DiscoveryProgress, dayKey: string, now: string): DiscoveryProgress => ({
  ...progress,
  exposureDays: progress.exposureDays.includes(dayKey) ? progress.exposureDays : [...progress.exposureDays, dayKey],
  updatedAt: now
});

export const recordSkippedDay = (progress: DiscoveryProgress, dayKey: string, now: string): DiscoveryProgress => ({
  ...progress,
  skippedOnDay: dayKey,
  updatedAt: now
});

export const recordStepCompletion = (progress: DiscoveryProgress, stepId: string, now: string): DiscoveryProgress => ({
  ...progress,
  completedStepIds: progress.completedStepIds.includes(stepId)
    ? progress.completedStepIds
    : [...progress.completedStepIds, stepId],
  updatedAt: now
});

export const recordFlowCompletion = (progress: DiscoveryProgress, now: string): DiscoveryProgress => ({
  ...progress,
  completedAt: now,
  updatedAt: now
});
