import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { emptyWellness } from './emptyWellness';
import {
  AssessmentProfile,
  DailyCheckIn,
  DecisionLog,
  CycleLog,
  CycleNotificationSettings,
  CyclePrediction,
  CyclePhase,
  CycleSymptom,
  FamilyConnection,
  FamilyEmergencyEvent,
  FamilyInvite,
  FamilyPermissions,
  FamilyRelationshipType,
  FamilyShareType,
  FamilyWellnessSummary,
  PublishedNutritionPlan,
  MoodSelection,
  Medication,
  MedicationLog,
  MedicationLogStatus,
  Nudge,
  NudgeAction,
  OnboardingProfile,
  PriorityPlan,
  ThemeMode,
  WearableDevice,
  WellnessSnapshot,
  HealthProfileSyncDiagnostics
} from '../types';
import { applyMoodImpact } from '../utils/wellness';
import { generatePriorityPlan, buildDecisionLog } from '../services/intelligenceEngine';
import { todayKey, toDayKey } from '../utils/date';
import {
  cancelAllMedicationScheduledNotifications,
  clearScheduledMedicationNotifications,
  initMedicationNotifications,
  requestMedicationNotificationPermissions,
  scheduleMedicationNotifications,
  scheduleSnoozeNotification
} from '../services/medicationNotificationService';
import {
  buildLogId,
  getMedicationOccurrencesForDate,
  getMedicationStatusForOccurrence,
  resolveMedicationSlotForOccurrence
} from '../services/medicationUtils';
import {
  buildCyclePrediction,
  getMostCommonSymptoms,
  getPhaseForDate
} from '../services/cyclePredictionService';
import { clearCycleNotifications, scheduleCycleNotifications } from '../services/cycleNotificationService';
import {
  buildFamilySummary,
  defaultFamilyPermissions,
  generateInviteCode,
  normalizeInviteCode,
  validateInviteCode
} from '../services/familyConnectService';
import {
  buildSessionFromAuthResponse,
  getCurrentAuthSession,
  logoutAuthSession,
  type AuthSessionResponse,
  type CurrentAuthSession
} from '../services/authService';
import {
  registerAccessTokenProvider,
  registerNetworkReachabilityProvider,
  registerNetworkTypeProvider,
  registerUnauthorizedHandler
} from '../services/apiClient';
import { recoverRegisteredHealthSyncRuntime } from '../services/healthSyncRuntimeRecovery';
import { processPendingHealthEvents, queueHealthEvent } from '../services/platformEventService';
import { initialRuntimeNetworkState, transitionRuntimeNetwork } from '../services/networkRuntimeService';
import {
  getPlatformHealthProfile,
  getPlatformHealthProfileSyncDiagnostics,
  mergePlatformProfileIntoOnboarding,
  processPendingHealthProfileSync,
  syncPlatformHealthProfile
} from '../services/platformHealthProfileService';
import { getPublishedNutritionPlan } from '../services/nutritionPlanService';
import { type PlatformHealthProfileBundle } from '../services/platformHealthProfileService';
import {
  assertCanonicalIdentity,
  createClientBootstrapState,
  isCanonicalNoData,
  resourceErrorCode,
  settleClientBootstrap,
  type ClientBootstrapState
} from './canonicalClientDataContract';
import { syncMedicationSnapshot } from '../services/medicationSyncService';
import { normalizeOnboardingProfile } from '../utils/healthProfile';
import { getIdentityScopedStorageKey, type StorageIdentity } from '../utils/identityScopedStorage';
import { deriveOnboardingGate, type OnboardingResumeStep, type OnboardingStatus } from '../utils/onboardingGate';
import { traceSessionLifecycle } from '../services/sessionLifecycleTrace';
import { clearPersistedAuthSession, readPersistedAuthSession, writePersistedAuthSession } from '../services/authSessionStore';
import { getAuthErrorCode, isTerminalSessionCode } from '../services/sessionLifecyclePolicy';
import { clearOnboardingRuntimeProgress } from '../services/onboardingRuntimeProgress';

type StoredAuthSession = CurrentAuthSession & {
  sessionToken: string;
};

type AppContextValue = {
  bootstrapped: boolean;
  clientBootstrap: ClientBootstrapState;
  canonicalProfile: PlatformHealthProfileBundle | null;
  onboardingStatus: OnboardingStatus;
  onboardingResumeStep: OnboardingResumeStep;
  devices: WearableDevice[];
  setDevices: React.Dispatch<React.SetStateAction<WearableDevice[]>>;
  wellness: WellnessSnapshot;
  setWellness: React.Dispatch<React.SetStateAction<WellnessSnapshot>>;
  mood: MoodSelection | null;
  setMood: React.Dispatch<React.SetStateAction<MoodSelection | null>>;
  onboarding: OnboardingProfile | null;
  setOnboarding: React.Dispatch<React.SetStateAction<OnboardingProfile | null>>;
  assessment: AssessmentProfile | null;
  setAssessment: React.Dispatch<React.SetStateAction<AssessmentProfile | null>>;
  authSession: StoredAuthSession | null;
  isAuthenticated: boolean;
  completeAuthentication: (session: AuthSessionResponse) => Promise<void>;
  markLoginPinSetupComplete: () => Promise<void>;
  checkIns: DailyCheckIn[];
  submitCheckIn: (checkIn: Omit<DailyCheckIn, 'dateISO'> & { stressLevel?: 1 | 2 | 3 | 4 | 5 }) => Promise<void>;
  hasCheckedInToday: boolean;
  priorityPlan: PriorityPlan | null;
  decisionLogs: DecisionLog[];
  nudges: Nudge[];
  logNudgeAction: (nudgeId: string, action: NudgeAction) => void;
  themeMode: ThemeMode;
  setThemeMode: React.Dispatch<React.SetStateAction<ThemeMode>>;
  logout: () => void;
  selectedDeviceId: string | null;
  setSelectedDeviceId: React.Dispatch<React.SetStateAction<string | null>>;
  wearableSetupCompleted: boolean;
  setWearableSetupCompleted: React.Dispatch<React.SetStateAction<boolean>>;
  medicationPermissionGranted: boolean;
  medications: Medication[];
  medicationLogs: MedicationLog[];
  requestMedicationPermission: () => Promise<boolean>;
  addMedication: (input: Omit<Medication, 'id' | 'createdAtISO' | 'updatedAtISO' | 'notificationIds'>) => Promise<void>;
  updateMedication: (medicationId: string, patch: Partial<Medication>) => Promise<void>;
  pauseMedication: (medicationId: string) => Promise<void>;
  deleteMedication: (medicationId: string) => Promise<void>;
  markMedicationAction: (params: {
    medicationId: string;
    scheduledForISO: string;
    status: Extract<MedicationLogStatus, 'taken' | 'snoozed' | 'skipped'>;
    snoozeMinutes?: 5 | 10 | 15 | 30;
  }) => Promise<void>;
  getMedicationTimelineForDate: (dateISO: string) => Array<{
    medication: Medication;
    scheduledForISO: string;
    status: MedicationLogStatus;
  }>;
  cycleLogs: CycleLog[];
  cycleNotificationSettings: CycleNotificationSettings;
  cyclePrediction: CyclePrediction;
  requestCyclePermission: () => Promise<boolean>;
  updateCycleNotificationSettings: (patch: Partial<CycleNotificationSettings>) => Promise<void>;
  logCycleForDate: (input: Omit<CycleLog, 'id' | 'createdAtISO' | 'updatedAtISO'>) => Promise<void>;
  getCycleDaySnapshot: (dateISO: string) => {
    phase: CyclePhase;
    isPeriodDay: boolean;
    isPredictedFertile: boolean;
    isPredictedOvulation: boolean;
    log: CycleLog | null;
  };
  getCycleInsights: () => {
    averageCycleLengthDays: number;
    averagePeriodDurationDays: number;
    confidence: CyclePrediction['confidence'];
    consistencyScore: number;
    commonSymptoms: Array<{ symptom: CycleSymptom; count: number }>;
  };
  familyInvites: FamilyInvite[];
  familyConnections: FamilyConnection[];
  familyEmergencyEvents: FamilyEmergencyEvent[];
  generateFamilyInvite: (prefix?: 'FIT' | 'CARE' | 'FTSY') => FamilyInvite;
  requestFamilyConnection: (params: {
    code: string;
    memberName: string;
    relationship: FamilyRelationshipType;
    visibilityLevel?: 'basic_support' | 'wellness_support';
    contactMethod?: 'phone' | 'whatsapp';
    contactValue?: string;
  }) => { ok: boolean; reason?: string; connectionId?: string };
  approveFamilyConnection: (connectionId: string, permissions: FamilyPermissions) => void;
  rejectFamilyConnection: (connectionId: string) => void;
  updateFamilyPermissions: (connectionId: string, permissions: Partial<FamilyPermissions>) => void;
  setFamilySharingPaused: (connectionId: string, paused: boolean) => void;
  disconnectFamilyMember: (connectionId: string) => void;
  sendFamilyPing: (connectionId: string, message: string) => Promise<void>;
  triggerFamilySOS: (connectionId: string, message?: string) => Promise<void>;
  getFamilySummary: (connectionId: string) => FamilyWellnessSummary | null;
  healthProfileSyncDiagnostics: HealthProfileSyncDiagnostics;
  retryPendingHealthProfileSync: () => Promise<void>;
  publishedNutritionPlan: PublishedNutritionPlan | null;
  refreshPublishedNutritionPlan: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

const STORAGE_KEYS = {
  onboarding: 'nuetra.onboarding',
  assessment: 'nuetra.assessment',
  theme: 'nuetra.theme',
  selectedDeviceId: 'nuetra.selectedDeviceId',
  wearableSetupCompleted: 'nuetra.wearableSetupCompleted',
  devices: 'nuetra.devices',
  medications: 'nuetra.medications',
  medicationLogs: 'nuetra.medicationLogs',
  medicationPermission: 'nuetra.medicationPermission',
  cycleLogs: 'nuetra.cycleLogs',
  cycleNotificationSettings: 'nuetra.cycleNotificationSettings',
  cyclePermission: 'nuetra.cyclePermission',
  familyInvites: 'nuetra.familyInvites',
  familyConnections: 'nuetra.familyConnections',
  familyEmergencyEvents: 'nuetra.familyEmergencyEvents',
  wellness: 'nuetra.wellness',
  checkIns: 'nuetra.checkIns',
  reportHistory: 'fiteatsy.reportHistory',
  sessionSignals: 'fiteatsy.sessionSignals.v1',
  platformActiveCareCase: 'fiteatsy.platform.activeCareCase.v1',
  platformSyncQueue: 'fiteatsy.platform.syncQueue.v1',
  canonicalProfile: 'fiteatsy.canonicalProfile.v1',
  publishedNutritionPlan: 'fiteatsy.publishedNutritionPlan.v1'
} as const;

const USER_SCOPED_STORAGE_KEYS = [
  STORAGE_KEYS.onboarding,
  STORAGE_KEYS.assessment,
  STORAGE_KEYS.selectedDeviceId,
  STORAGE_KEYS.wearableSetupCompleted,
  STORAGE_KEYS.devices,
  STORAGE_KEYS.medications,
  STORAGE_KEYS.medicationLogs,
  STORAGE_KEYS.medicationPermission,
  STORAGE_KEYS.cycleLogs,
  STORAGE_KEYS.cycleNotificationSettings,
  STORAGE_KEYS.cyclePermission,
  STORAGE_KEYS.familyInvites,
  STORAGE_KEYS.familyConnections,
  STORAGE_KEYS.familyEmergencyEvents,
  STORAGE_KEYS.wellness,
  STORAGE_KEYS.checkIns,
  STORAGE_KEYS.reportHistory,
  STORAGE_KEYS.sessionSignals,
  STORAGE_KEYS.platformActiveCareCase,
  STORAGE_KEYS.platformSyncQueue,
  STORAGE_KEYS.canonicalProfile,
  STORAGE_KEYS.publishedNutritionPlan
] as const;

const toSessionStorageIdentity = (session: StoredAuthSession | null): StorageIdentity | null =>
  session
    ? {
        userId: session.accountId,
        clientId: session.client.fiteatsyClientId
      }
    : null;

const getSessionScopedKey = (baseKey: string, session: StoredAuthSession | null) =>
  getIdentityScopedStorageKey(baseKey, toSessionStorageIdentity(session));

const getSessionAuthorityKey = (session: StoredAuthSession | null) =>
  session ? `${session.accountId}:${session.client.fiteatsyClientId}:${session.sessionToken}` : null;

const removeLegacyUserStorage = () => {
  const legacyKeys = USER_SCOPED_STORAGE_KEYS.map((key) => AsyncStorage.removeItem(key));
  return Promise.all(legacyKeys);
};

const safeParse = <T,>(raw: string | null, fallback: T): T => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const AppProvider = ({ children }: { children: React.ReactNode }) => {
  const [bootstrapped, setBootstrapped] = useState(false);
  const [clientBootstrap, setClientBootstrap] = useState<ClientBootstrapState>(createClientBootstrapState);
  const [canonicalProfile, setCanonicalProfile] = useState<PlatformHealthProfileBundle | null>(null);
  const [onboardingStatus, setOnboardingStatus] = useState<OnboardingStatus>('UNKNOWN');
  const [onboardingResumeStep, setOnboardingResumeStep] = useState<OnboardingResumeStep>('basics');
  const [devices, setDevicesState] = useState<WearableDevice[]>([]);
  const [wellness, setWellnessState] = useState<WellnessSnapshot>(emptyWellness);
  const [mood, setMood] = useState<MoodSelection | null>(null);
  const [onboarding, setOnboardingState] = useState<OnboardingProfile | null>(null);
  const [assessment, setAssessmentState] = useState<AssessmentProfile | null>(null);
  const [authSession, setAuthSessionState] = useState<StoredAuthSession | null>(null);
  const sessionGenerationRef = useRef(0);
  const sessionAuthorityKeyRef = useRef<string | null>(null);
  const [checkIns, setCheckIns] = useState<DailyCheckIn[]>([]);
  const [priorityPlan, setPriorityPlan] = useState<PriorityPlan | null>(null);
  const [decisionLogs, setDecisionLogs] = useState<DecisionLog[]>([]);
  const [nudges, setNudges] = useState<Nudge[]>([]);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('dark');
  const [selectedDeviceId, setSelectedDeviceIdState] = useState<string | null>(null);
  const [wearableSetupCompleted, setWearableSetupCompletedState] = useState(false);
  const [medicationPermissionGranted, setMedicationPermissionGranted] = useState(false);
  const [medications, setMedications] = useState<Medication[]>([]);
  const [medicationLogs, setMedicationLogs] = useState<MedicationLog[]>([]);
  const [cycleLogs, setCycleLogs] = useState<CycleLog[]>([]);
  const [cyclePermissionGranted, setCyclePermissionGranted] = useState(false);
  const [cycleNotificationSettings, setCycleNotificationSettings] = useState<CycleNotificationSettings>({
    enabled: false,
    reminderTime24h: '20:00',
    notificationIds: []
  });
  const [familyInvites, setFamilyInvites] = useState<FamilyInvite[]>([]);
  const [familyConnections, setFamilyConnections] = useState<FamilyConnection[]>([]);
  const [familyEmergencyEvents, setFamilyEmergencyEvents] = useState<FamilyEmergencyEvent[]>([]);
  const [healthProfileSyncDiagnostics, setHealthProfileSyncDiagnosticsState] = useState<HealthProfileSyncDiagnostics>({
    status: 'synced',
    lastAttemptAt: null,
    lastSuccessAt: null,
    retryCount: 0
  });
  const [publishedNutritionPlan, setPublishedNutritionPlan] = useState<PublishedNutritionPlan | null>(null);
  const userId = authSession?.accountId ?? '';
  const clientId = authSession?.client.fiteatsyClientId ?? '';
  const isAuthenticated = authSession !== null;

  const getUserStorageKey = useCallback(
    (baseKey: string) => getSessionScopedKey(baseKey, authSession),
    [authSession]
  );

  const currentStorageIdentity = useMemo(
    () => (authSession ? { userId: authSession.accountId, clientId: authSession.client.fiteatsyClientId } : null),
    [authSession]
  );

  const refreshHealthProfileSyncDiagnostics = useCallback(async (identity = currentStorageIdentity) => {
    const diagnostics = await getPlatformHealthProfileSyncDiagnostics(identity);
    setHealthProfileSyncDiagnosticsState(diagnostics);
    return diagnostics;
  }, [currentStorageIdentity]);

  const retryPendingHealthProfileSync = useCallback(async () => {
    if (!currentStorageIdentity) return;
    await processPendingHealthProfileSync(currentStorageIdentity);
    await processPendingHealthEvents(currentStorageIdentity);
    await refreshHealthProfileSyncDiagnostics(currentStorageIdentity);
  }, [currentStorageIdentity, refreshHealthProfileSyncDiagnostics]);

  const refreshPublishedNutritionPlan = useCallback(async () => {
    if (!authSession) {
      setPublishedNutritionPlan(null);
      setClientBootstrap(createClientBootstrapState());
      return;
    }
    setClientBootstrap((previous) => ({
      ...previous,
      status: 'LOADING',
      nutrition: { status: 'LOADING', errorCode: null }
    }));
    try {
      const plan = await getPublishedNutritionPlan();
      setPublishedNutritionPlan(plan);
      const scopedKey = getSessionScopedKey(STORAGE_KEYS.publishedNutritionPlan, authSession);
      if (scopedKey) await AsyncStorage.setItem(scopedKey, JSON.stringify(plan));
      setClientBootstrap((previous) => settleClientBootstrap({
        ...previous,
        nutrition: { status: 'READY', errorCode: null }
      }));
      console.info('[CanonicalData] nutrition projection resolved', {
        authenticatedUserId: authSession.accountId,
        nutritionClientId: authSession.client.fiteatsyClientId,
        planId: plan.plan.id,
        planVersionId: plan.version.id
      });
    } catch (error) {
      if (isCanonicalNoData(error)) {
        setPublishedNutritionPlan(null);
        const scopedKey = getSessionScopedKey(STORAGE_KEYS.publishedNutritionPlan, authSession);
        if (scopedKey) await AsyncStorage.removeItem(scopedKey);
        setClientBootstrap((previous) => settleClientBootstrap({
          ...previous,
          nutrition: { status: 'NO_DATA', errorCode: null }
        }));
        return;
      }
      console.warn('[CanonicalData] nutrition projection refresh failed; retaining last valid plan', {
        authenticatedUserId: authSession.accountId,
        nutritionClientId: authSession.client.fiteatsyClientId,
        errorCode: resourceErrorCode(error)
      });
      setClientBootstrap((previous) => settleClientBootstrap({
        ...previous,
        nutrition: { status: 'ERROR', errorCode: resourceErrorCode(error) }
      }));
    }
  }, [authSession]);

  const setUserStorageItem = useCallback(
    (baseKey: string, value: string) => {
      const scopedKey = getUserStorageKey(baseKey);
      if (scopedKey) {
        AsyncStorage.setItem(scopedKey, value);
      }
    },
    [getUserStorageKey]
  );

  const removeUserStorageItem = useCallback(
    (baseKey: string) => {
      const scopedKey = getUserStorageKey(baseKey);
      if (scopedKey) {
        AsyncStorage.removeItem(scopedKey);
      }
    },
    [getUserStorageKey]
  );

  const clearPersistedAuth = useCallback((_sessionToClear: StoredAuthSession | null = null) => {
    sessionGenerationRef.current += 1;
    sessionAuthorityKeyRef.current = null;
    setAuthSessionState(null);
    setCanonicalProfile(null);
    setPublishedNutritionPlan(null);
    setClientBootstrap(createClientBootstrapState());
    setOnboardingStatus('NOT_STARTED');
    setOnboardingResumeStep('basics');
    void clearPersistedAuthSession();
    // Identity-scoped clinical data and pending queues survive logout/session expiry.
    // They cannot be read by another account and are needed after reauthentication.
    void removeLegacyUserStorage();
  }, []);

  const persistAuthSession = useCallback(async (session: StoredAuthSession | null) => {
    const nextAuthorityKey = getSessionAuthorityKey(session);
    if (nextAuthorityKey !== sessionAuthorityKeyRef.current) {
      sessionGenerationRef.current += 1;
      sessionAuthorityKeyRef.current = nextAuthorityKey;
    }
    setAuthSessionState(session);
    if (session) {
      await writePersistedAuthSession(JSON.stringify(session));
    } else {
      await clearPersistedAuthSession();
    }
  }, []);

  const completeAuthentication = useCallback(async (session: AuthSessionResponse) => {
    const fallback = buildSessionFromAuthResponse(session);
    if (!fallback) throw new Error('AUTH_SESSION_IDENTITY_MISSING');
    const localSession: StoredAuthSession = { ...fallback, sessionToken: session.sessionToken };
    setOnboardingStatus('UNKNOWN');
    setOnboardingResumeStep(null);
    // Authentication is complete once the canonical local session is durable.
    // Profile, onboarding, Nutrition and Health reconciliation must not delay navigation.
    await persistAuthSession(localSession);
    const readSessionScoped = (key: string) => {
      const scopedKey = getSessionScopedKey(key, localSession);
      return scopedKey
        ? AsyncStorage.getItem(scopedKey).catch(() => null)
        : Promise.resolve(null);
    };
    const [storedWearableSetupCompleted, storedOnboarding, storedCanonicalProfile] = await Promise.all([
      readSessionScoped(STORAGE_KEYS.wearableSetupCompleted),
      readSessionScoped(STORAGE_KEYS.onboarding),
      readSessionScoped(STORAGE_KEYS.canonicalProfile)
    ]);
    const cachedOnboarding = safeParse<OnboardingProfile | null>(storedOnboarding, null);
    const cachedCanonicalProfile = safeParse<PlatformHealthProfileBundle | null>(storedCanonicalProfile, null);
    const identityMatchedCanonicalProfile = cachedCanonicalProfile?.profile.userId === localSession.accountId
      ? cachedCanonicalProfile
      : null;
    const hasCompletedAppShell = storedWearableSetupCompleted === '1'
      || deriveOnboardingGate(identityMatchedCanonicalProfile?.profile ?? null).status === 'COMPLETED'
      || deriveOnboardingGate(cachedOnboarding).status === 'COMPLETED';

    if (cachedOnboarding) setOnboardingState(normalizeOnboardingProfile(cachedOnboarding));
    if (identityMatchedCanonicalProfile) setCanonicalProfile(identityMatchedCanonicalProfile);
    if (hasCompletedAppShell) {
      // Completion belongs to the authenticated identity and survives logout.
      // Restore it before SignIn mounts Splash and never let a stale/incomplete
      // remote projection reopen onboarding for an established client.
      setWearableSetupCompletedState(true);
      setOnboardingStatus('COMPLETED');
      setOnboardingResumeStep(null);
      const completionKey = getSessionScopedKey(STORAGE_KEYS.wearableSetupCompleted, localSession);
      if (completionKey) await AsyncStorage.setItem(completionKey, '1');
      void clearOnboardingRuntimeProgress(localSession.client.fiteatsyClientId);
    }
    const authenticationGeneration = sessionGenerationRef.current;
    const isCurrentAuthentication = () => sessionGenerationRef.current === authenticationGeneration;

    void (async () => {
      try {
        const current = await getCurrentAuthSession(session.sessionToken);
        if (!isCurrentAuthentication()) return;
        const authenticatedSession: StoredAuthSession = {
          ...current,
          sessionToken: session.sessionToken
        };
        await persistAuthSession(authenticatedSession);
        const remoteBundle = await getPlatformHealthProfile(session.sessionToken);
        if (!isCurrentAuthentication()) return;
        if (remoteBundle.profile.userId !== current.accountId) throw new Error('CANONICAL_IDENTITY_MISMATCH');
        setCanonicalProfile(remoteBundle);
        const canonicalKey = getSessionScopedKey(STORAGE_KEYS.canonicalProfile, authenticatedSession);
        if (canonicalKey) await AsyncStorage.setItem(canonicalKey, JSON.stringify(remoteBundle));
        setOnboardingState((previous) => {
          const baseProfile = previous ?? normalizeOnboardingProfile({
            name: current.user.name,
            createdAtISO: current.user.createdAtISO ?? remoteBundle.profile.createdAtISO
          });
          const normalized = normalizeOnboardingProfile(mergePlatformProfileIntoOnboarding(baseProfile, remoteBundle.profile));
          const onboardingKey = getSessionScopedKey(STORAGE_KEYS.onboarding, authenticatedSession);
          if (onboardingKey) void AsyncStorage.setItem(onboardingKey, JSON.stringify(normalized));
          return normalized;
        });
        if (!hasCompletedAppShell) {
          const gate = deriveOnboardingGate(remoteBundle.profile);
          setOnboardingStatus(gate.status);
          setOnboardingResumeStep(gate.resumeStep);
        }
        try {
          const plan = await getPublishedNutritionPlan(session.sessionToken);
          if (!isCurrentAuthentication()) return;
          setPublishedNutritionPlan(plan);
          const planKey = getSessionScopedKey(STORAGE_KEYS.publishedNutritionPlan, authenticatedSession);
          if (planKey) await AsyncStorage.setItem(planKey, JSON.stringify(plan));
        } catch (error) {
          if (!isCurrentAuthentication()) return;
          if (!isCanonicalNoData(error)) {
            console.warn('[CanonicalData] post-auth nutrition projection deferred', { errorCode: resourceErrorCode(error) });
          }
        }
      } catch (error) {
        if (!isCurrentAuthentication()) return;
        if (isTerminalSessionCode(getAuthErrorCode(error)) || (error instanceof Error && error.message === 'CANONICAL_IDENTITY_MISMATCH')) {
          clearPersistedAuth(localSession);
          return;
        }
        if (isCanonicalNoData(error) && !hasCompletedAppShell) {
          setOnboardingStatus('UNKNOWN');
          setOnboardingResumeStep(null);
        }
        console.warn('[AppContext] auth/me refresh deferred after fresh login', {
          errorCode: resourceErrorCode(error)
        });
        try {
          const plan = await getPublishedNutritionPlan(session.sessionToken);
          if (!isCurrentAuthentication()) return;
          setPublishedNutritionPlan(plan);
          const planKey = getSessionScopedKey(STORAGE_KEYS.publishedNutritionPlan, localSession);
          if (planKey) await AsyncStorage.setItem(planKey, JSON.stringify(plan));
        } catch (nutritionError) {
          if (!isCurrentAuthentication()) return;
          if (!isCanonicalNoData(nutritionError)) {
            console.warn('[CanonicalData] independent post-auth nutrition projection deferred', {
              errorCode: resourceErrorCode(nutritionError)
            });
          }
        }
      }
    })();
  }, [clearPersistedAuth, persistAuthSession]);

  const markLoginPinSetupComplete = useCallback(async () => {
    if (!authSession) return;
    await persistAuthSession({
      ...authSession,
      requiresPinSetup: false,
      requiresPinChange: false
    });
  }, [authSession, persistAuthSession]);

  useEffect(() => {
    registerAccessTokenProvider(() => authSession?.sessionToken ?? null);
  }, [authSession]);

  const networkTypeRef = useRef('UNKNOWN');
  const networkReachabilityRef = useRef<boolean | null>(null);
  const runtimeNetworkStateRef = useRef(initialRuntimeNetworkState());
  const recoveryInFlightRef = useRef<Promise<void> | null>(null);
  const recoverPendingRuntime = useCallback(() => {
    if (!authSession) return Promise.resolve();
    if (recoveryInFlightRef.current) return recoveryInFlightRef.current;
    const recovery = (async () => {
      try {
        await retryPendingHealthProfileSync();
      } catch (error) {
        console.warn('[NetworkRecovery] queued health replay deferred', { errorCode: resourceErrorCode(error) });
      }
      try {
        await recoverRegisteredHealthSyncRuntime(authSession.accountId);
      } catch (error) {
        console.warn('[NetworkRecovery] health score refresh deferred', { errorCode: resourceErrorCode(error) });
      }
      try {
        await refreshPublishedNutritionPlan();
      } catch (error) {
        console.warn('[NetworkRecovery] nutrition refresh deferred', { errorCode: resourceErrorCode(error) });
      }
    })().finally(() => {
      if (recoveryInFlightRef.current === recovery) recoveryInFlightRef.current = null;
    });
    recoveryInFlightRef.current = recovery;
    return recovery;
  }, [authSession, refreshPublishedNutritionPlan, retryPendingHealthProfileSync]);
  useEffect(() => {
    registerNetworkTypeProvider(() => networkTypeRef.current);
    registerNetworkReachabilityProvider(() => networkReachabilityRef.current);
    return () => {
      registerNetworkTypeProvider(null);
      registerNetworkReachabilityProvider(null);
    };
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(({ serverCode }) => {
      // A generic 401 can be caused by an access-token race or transient server
      // state. Only explicit terminal server evidence may destroy local identity.
      if (isTerminalSessionCode(serverCode)) {
        clearPersistedAuth(authSession);
      }
    });
    return () => registerUnauthorizedHandler(null);
  }, [authSession, clearPersistedAuth]);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        traceSessionLifecycle('APP_START');
        traceSessionLifecycle('LOCAL_SESSION_READ_START');
        const [storedAuth, storedTheme] = await Promise.all([
          readPersistedAuthSession(),
          AsyncStorage.getItem(STORAGE_KEYS.theme)
        ]);

        if (storedTheme === 'light' || storedTheme === 'dark') {
          setThemeModeState(storedTheme);
        }

        let sessionForStorage: StoredAuthSession | null = null;
        if (storedAuth) {
          const parsed = safeParse<StoredAuthSession | null>(storedAuth, null);
          if (parsed?.sessionToken) {
            setAuthSessionState(parsed);
            sessionGenerationRef.current += 1;
            sessionAuthorityKeyRef.current = getSessionAuthorityKey(parsed);
            sessionForStorage = parsed;
            traceSessionLifecycle('LOCAL_SESSION_READ_SUCCESS');
            // Local persisted identity is authoritative for initial navigation.
            // Remote validation is reconciled after the authenticated shell mounts.
          }
        }

        if (!sessionForStorage) {
          traceSessionLifecycle('LOCAL_SESSION_READ_EMPTY');
          setOnboardingStatus('NOT_STARTED');
          setOnboardingResumeStep('basics');
          return;
        }

        const readScoped = (key: string) => {
          const scopedKey = getSessionScopedKey(key, sessionForStorage);
          return scopedKey ? AsyncStorage.getItem(scopedKey) : Promise.resolve(null);
        };
        const bootstrapGeneration = sessionGenerationRef.current;
        const isCurrentBootstrap = () => sessionGenerationRef.current === bootstrapGeneration;

        const [
          storedOnboarding,
          storedAssessment,
          storedSelectedDeviceId,
          storedWearableSetupCompleted,
          storedDevices,
          storedMedications,
          storedMedicationLogs,
          storedMedicationPermission,
          storedCycleLogs,
          storedCycleSettings,
          storedCyclePermission,
          storedFamilyInvites,
          storedFamilyConnections,
          storedFamilyEmergencyEvents,
          storedWellness,
          storedCheckIns,
          storedCanonicalProfile,
          storedPublishedNutritionPlan
        ] = await Promise.all([
          readScoped(STORAGE_KEYS.onboarding),
          readScoped(STORAGE_KEYS.assessment),
          readScoped(STORAGE_KEYS.selectedDeviceId),
          readScoped(STORAGE_KEYS.wearableSetupCompleted),
          readScoped(STORAGE_KEYS.devices),
          readScoped(STORAGE_KEYS.medications),
          readScoped(STORAGE_KEYS.medicationLogs),
          readScoped(STORAGE_KEYS.medicationPermission),
          readScoped(STORAGE_KEYS.cycleLogs),
          readScoped(STORAGE_KEYS.cycleNotificationSettings),
          readScoped(STORAGE_KEYS.cyclePermission),
          readScoped(STORAGE_KEYS.familyInvites),
          readScoped(STORAGE_KEYS.familyConnections),
          readScoped(STORAGE_KEYS.familyEmergencyEvents),
          readScoped(STORAGE_KEYS.wellness),
          readScoped(STORAGE_KEYS.checkIns),
          readScoped(STORAGE_KEYS.canonicalProfile),
          readScoped(STORAGE_KEYS.publishedNutritionPlan)
        ]);

        let identity: { userId: string; clientId: string };
        try {
          identity = assertCanonicalIdentity({
            authenticatedUserId: sessionForStorage.accountId,
            sessionUserId: sessionForStorage.user.id,
            clientId: sessionForStorage.client.fiteatsyClientId
          });
        } catch {
          console.error('[CanonicalData] rejected mismatched authenticated identity');
          clearPersistedAuth(sessionForStorage);
          return;
        }
        const cachedCanonicalProfile = safeParse<PlatformHealthProfileBundle | null>(storedCanonicalProfile, null);
        const cachedPublishedPlan = safeParse<PublishedNutritionPlan | null>(storedPublishedNutritionPlan, null);
        if (cachedCanonicalProfile?.profile.userId === identity.userId) {
          setCanonicalProfile(cachedCanonicalProfile);
          const cachedGate = deriveOnboardingGate(cachedCanonicalProfile.profile);
          setOnboardingStatus(cachedGate.status);
          setOnboardingResumeStep(cachedGate.resumeStep);
        }
        if (cachedPublishedPlan) setPublishedNutritionPlan(cachedPublishedPlan);
        setClientBootstrap({
          status: 'LOADING',
          ...identity,
          profile: { status: 'LOADING', errorCode: null },
          nutrition: { status: 'LOADING', errorCode: null }
        });

        if (storedOnboarding) {
          const parsed = safeParse<OnboardingProfile | null>(storedOnboarding, null);
          if (parsed && typeof parsed === 'object') {
            const normalized = normalizeOnboardingProfile(parsed);
            setOnboardingState(normalized);
            if (!cachedCanonicalProfile) {
              const localGate = deriveOnboardingGate(normalized);
              setOnboardingStatus(localGate.status);
              setOnboardingResumeStep(localGate.resumeStep);
            }
            const scopedKey = getSessionScopedKey(STORAGE_KEYS.onboarding, sessionForStorage);
            if (scopedKey) {
              AsyncStorage.setItem(scopedKey, JSON.stringify(normalized));
            }
          }
        }
        if (storedAssessment) {
          const parsed = safeParse<AssessmentProfile | null>(storedAssessment, null);
          if (parsed && typeof parsed === 'object') setAssessmentState(parsed);
        }
        const hasCompletedAppShell = storedWearableSetupCompleted === '1';
        if (hasCompletedAppShell) {
          // Restore established completion evidence before releasing Splash.
          // This prevents an incomplete legacy profile projection or stale runtime
          // checkpoint from reopening onboarding for a returning client.
          setWearableSetupCompletedState(true);
          setOnboardingStatus('COMPLETED');
          setOnboardingResumeStep(null);
          void clearOnboardingRuntimeProgress(sessionForStorage.client.fiteatsyClientId);
        }
        setBootstrapped(true);
        void initMedicationNotifications().catch((error) => {
          console.warn('[AppContext] medication notification initialization deferred', {
            errorCode: resourceErrorCode(error)
          });
        });

        void (async () => {
          try {
            const refreshed = await getCurrentAuthSession(sessionForStorage.sessionToken);
            if (!isCurrentBootstrap()) return;
            if (refreshed.accountId !== identity.userId) throw new Error('CANONICAL_IDENTITY_MISMATCH');
            await persistAuthSession({ ...refreshed, sessionToken: sessionForStorage.sessionToken });
          } catch (error) {
            if (!isCurrentBootstrap()) return;
            if (isTerminalSessionCode(getAuthErrorCode(error))) {
              clearPersistedAuth(sessionForStorage);
              return;
            }
            if (error instanceof Error && error.message === 'CANONICAL_IDENTITY_MISMATCH') {
              clearPersistedAuth(sessionForStorage);
              return;
            }
            console.warn('[AppContext] background auth/session reconciliation deferred', {
              errorCode: resourceErrorCode(error)
            });
          }
        })();

        void (async () => {
          try {
            await processPendingHealthProfileSync(toSessionStorageIdentity(sessionForStorage));
            await processPendingHealthEvents(toSessionStorageIdentity(sessionForStorage));
            if (!isCurrentBootstrap()) return;
          } catch (error) {
            console.warn('[CanonicalData] pending profile sync deferred', {
              errorCode: resourceErrorCode(error)
            });
          }
          traceSessionLifecycle('REMOTE_PROFILE_START');
          try {
            const remoteBundle = await getPlatformHealthProfile(sessionForStorage.sessionToken);
            if (!isCurrentBootstrap()) return;
            if (remoteBundle.profile.userId !== identity.userId) throw new Error('CANONICAL_IDENTITY_MISMATCH');
            setCanonicalProfile(remoteBundle);
            const canonicalKey = getSessionScopedKey(STORAGE_KEYS.canonicalProfile, sessionForStorage);
            if (canonicalKey) await AsyncStorage.setItem(canonicalKey, JSON.stringify(remoteBundle));
            if (!hasCompletedAppShell) {
              const gate = deriveOnboardingGate(remoteBundle.profile);
              setOnboardingStatus(gate.status);
              setOnboardingResumeStep(gate.resumeStep);
            }
            setOnboardingState((previous) => {
              const baseProfile = previous ?? normalizeOnboardingProfile({
                name: sessionForStorage.user.name,
                createdAtISO: sessionForStorage.user.createdAtISO ?? remoteBundle.profile.createdAtISO
              });
              const normalized = normalizeOnboardingProfile(mergePlatformProfileIntoOnboarding(baseProfile, remoteBundle.profile));
              const scopedKey = getSessionScopedKey(STORAGE_KEYS.onboarding, sessionForStorage);
              if (scopedKey) void AsyncStorage.setItem(scopedKey, JSON.stringify(normalized));
              return normalized;
            });
            setClientBootstrap((previous) => ({ ...previous, profile: { status: 'READY', errorCode: null } }));
            traceSessionLifecycle('REMOTE_PROFILE_END', { outcome: 'SUCCESS' });
          } catch (error) {
            if (!isCurrentBootstrap()) return;
            if (error instanceof Error && error.message === 'CANONICAL_IDENTITY_MISMATCH') {
              clearPersistedAuth(sessionForStorage);
              return;
            }
            if (isCanonicalNoData(error)) {
              setClientBootstrap((previous) => ({ ...previous, profile: { status: 'NO_DATA', errorCode: null } }));
              // An absent remote projection is not evidence that an existing user
              // has never completed onboarding. Preserve local routing evidence.
            } else {
              setClientBootstrap((previous) => ({ ...previous, profile: { status: 'ERROR', errorCode: resourceErrorCode(error) } }));
            }
            console.warn('[CanonicalData] profile projection failed; retaining last valid profile', {
              authenticatedUserId: identity.userId,
              clientId: identity.clientId,
              errorCode: resourceErrorCode(error)
            });
            if (!cachedCanonicalProfile && !storedOnboarding) {
              setOnboardingStatus('UNKNOWN');
              setOnboardingResumeStep(null);
            }
            traceSessionLifecycle('REMOTE_PROFILE_END', { outcome: resourceErrorCode(error) });
          }
        })();

        void getPlatformHealthProfileSyncDiagnostics(toSessionStorageIdentity(sessionForStorage))
          .then((diagnostics) => {
            if (isCurrentBootstrap()) setHealthProfileSyncDiagnosticsState(diagnostics);
          })
          .catch((error) => console.warn('[CanonicalData] profile diagnostics deferred', {
            errorCode: resourceErrorCode(error)
          }));

        void (async () => {
          try {
            const plan = await getPublishedNutritionPlan();
            if (!isCurrentBootstrap()) return;
            setPublishedNutritionPlan(plan);
            const planKey = getSessionScopedKey(STORAGE_KEYS.publishedNutritionPlan, sessionForStorage);
            if (planKey) await AsyncStorage.setItem(planKey, JSON.stringify(plan));
            setClientBootstrap((previous) => ({ ...previous, nutrition: { status: 'READY', errorCode: null } }));
          } catch (error) {
            if (!isCurrentBootstrap()) return;
            if (isCanonicalNoData(error)) {
              setPublishedNutritionPlan(null);
              const planKey = getSessionScopedKey(STORAGE_KEYS.publishedNutritionPlan, sessionForStorage);
              if (planKey) await AsyncStorage.removeItem(planKey);
              setClientBootstrap((previous) => ({ ...previous, nutrition: { status: 'NO_DATA', errorCode: null } }));
            } else {
              console.warn('[CanonicalData] nutrition projection failed; retaining last valid plan', {
                authenticatedUserId: identity.userId,
                clientId: identity.clientId,
                errorCode: resourceErrorCode(error)
              });
              setClientBootstrap((previous) => ({ ...previous, nutrition: { status: 'ERROR', errorCode: resourceErrorCode(error) } }));
            }
          }
          setClientBootstrap((previous) => settleClientBootstrap(previous));
        })();
        if (storedSelectedDeviceId) {
          setSelectedDeviceIdState(storedSelectedDeviceId);
        }
        if (storedWearableSetupCompleted) {
          setWearableSetupCompletedState(storedWearableSetupCompleted === '1');
        }
        if (storedDevices) {
          const parsed = safeParse<WearableDevice[]>(storedDevices, []);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setDevicesState(parsed);
          }
        }
        if (storedMedications) {
          const parsed = safeParse<Medication[]>(storedMedications, []);
          if (Array.isArray(parsed)) setMedications(parsed);
        }
        if (storedMedicationLogs) {
          const parsed = safeParse<MedicationLog[]>(storedMedicationLogs, []);
          if (Array.isArray(parsed)) setMedicationLogs(parsed);
        }
        if (storedMedicationPermission === '1') {
          setMedicationPermissionGranted(true);
        }
        if (storedCycleLogs) {
          const parsed = safeParse<CycleLog[]>(storedCycleLogs, []);
          if (Array.isArray(parsed)) setCycleLogs(parsed);
        }
        if (storedCycleSettings) {
          const parsed = safeParse<Partial<CycleNotificationSettings>>(storedCycleSettings, {});
          if (parsed && typeof parsed === 'object') {
            setCycleNotificationSettings({
              enabled: Boolean(parsed.enabled),
              reminderTime24h: typeof parsed.reminderTime24h === 'string' ? parsed.reminderTime24h : '20:00',
              notificationIds: Array.isArray(parsed.notificationIds) ? parsed.notificationIds : []
            });
          }
        }
        if (storedCyclePermission === '1') {
          setCyclePermissionGranted(true);
        }
        if (storedFamilyInvites) {
          const parsed = safeParse<FamilyInvite[]>(storedFamilyInvites, []);
          if (Array.isArray(parsed)) setFamilyInvites(parsed);
        }
        if (storedFamilyConnections) {
          const parsed = safeParse<FamilyConnection[]>(storedFamilyConnections, []);
          if (Array.isArray(parsed)) setFamilyConnections(parsed);
        }
        if (storedFamilyEmergencyEvents) {
          const parsed = safeParse<FamilyEmergencyEvent[]>(storedFamilyEmergencyEvents, []);
          if (Array.isArray(parsed)) setFamilyEmergencyEvents(parsed);
        }
        if (storedWellness) setWellnessState(safeParse<WellnessSnapshot>(storedWellness, emptyWellness));
        if (storedCheckIns) setCheckIns(safeParse<DailyCheckIn[]>(storedCheckIns, []));
      } finally {
        setBootstrapped(true);
      }
    };

    bootstrap();
  }, [clearPersistedAuth, persistAuthSession]);

  const setOnboarding = useCallback<React.Dispatch<React.SetStateAction<OnboardingProfile | null>>>(
    (updater) => {
      setOnboardingState((previous) => {
        const next = typeof updater === 'function' ? updater(previous) : updater;
        if (next) {
          const normalized = normalizeOnboardingProfile(next);
          setUserStorageItem(STORAGE_KEYS.onboarding, JSON.stringify(normalized));
          if (userId) {
            void queueHealthEvent({
              userId,
              clientId,
              onboarding: normalized,
              eventType: previous ? 'profile_updated' : 'profile_created',
              eventSource: 'mobile.onboarding',
              eventPayload: {
                careTrack: normalized.careTrack,
                gender: normalized.gender,
                wearablePreference: normalized.wearablePreference,
                primaryGoal: normalized.primaryGoal ?? null,
                secondaryGoals: normalized.secondaryGoals
              }
            });
            void syncPlatformHealthProfile(normalized, assessment, currentStorageIdentity).finally(() => {
              void refreshHealthProfileSyncDiagnostics(currentStorageIdentity);
            }).catch(() => undefined);
          }
          return normalized;
        } else {
          removeUserStorageItem(STORAGE_KEYS.onboarding);
        }
        return next;
      });
    },
    [assessment, clientId, currentStorageIdentity, refreshHealthProfileSyncDiagnostics, removeUserStorageItem, setUserStorageItem, userId]
  );

  const setAssessment = useCallback<React.Dispatch<React.SetStateAction<AssessmentProfile | null>>>(
    (updater) => {
      setAssessmentState((previous) => {
        const next = typeof updater === 'function' ? updater(previous) : updater;
        if (next) {
          setUserStorageItem(STORAGE_KEYS.assessment, JSON.stringify(next));
          if (userId) {
            void queueHealthEvent({
              userId,
              clientId,
              onboarding,
              eventType: 'assessment_completed',
              eventSource: 'mobile.assessment',
              eventPayload: {
                goal: next.goal,
                stressLevel: next.stressLevel,
                sleepQuality: next.sleepQuality,
                physicalDistress: next.physicalDistress
              }
            });
            void syncPlatformHealthProfile(onboarding, next, currentStorageIdentity).finally(() => {
              void refreshHealthProfileSyncDiagnostics(currentStorageIdentity);
            }).catch(() => undefined);
          }
        } else {
          removeUserStorageItem(STORAGE_KEYS.assessment);
        }
        return next;
      });
    },
    [clientId, currentStorageIdentity, onboarding, refreshHealthProfileSyncDiagnostics, removeUserStorageItem, setUserStorageItem, userId]
  );

  const setThemeMode = useCallback<React.Dispatch<React.SetStateAction<ThemeMode>>>(
    (updater) => {
      setThemeModeState((previous) => {
        const next = typeof updater === 'function' ? updater(previous) : updater;
        AsyncStorage.setItem(STORAGE_KEYS.theme, next);
        return next;
      });
    },
    []
  );

  const setSelectedDeviceId = useCallback<React.Dispatch<React.SetStateAction<string | null>>>(
    (updater) => {
      setSelectedDeviceIdState((previous) => {
        const next = typeof updater === 'function' ? updater(previous) : updater;
        if (next) {
          setUserStorageItem(STORAGE_KEYS.selectedDeviceId, next);
        } else {
          removeUserStorageItem(STORAGE_KEYS.selectedDeviceId);
        }
        return next;
      });
    },
    [removeUserStorageItem, setUserStorageItem]
  );

  const setWearableSetupCompleted = useCallback<React.Dispatch<React.SetStateAction<boolean>>>(
    (updater) => {
      setWearableSetupCompletedState((previous) => {
        const next = typeof updater === 'function' ? updater(previous) : updater;
        setUserStorageItem(STORAGE_KEYS.wearableSetupCompleted, next ? '1' : '0');
        return next;
      });
    },
    [setUserStorageItem]
  );

  const setDevices = useCallback<React.Dispatch<React.SetStateAction<WearableDevice[]>>>(
    (updater) => {
      setDevicesState((previous) => {
        const next = typeof updater === 'function' ? updater(previous) : updater;
        setUserStorageItem(STORAGE_KEYS.devices, JSON.stringify(next));
        return next;
      });
    },
    [setUserStorageItem]
  );

  const persistMedications = useCallback((next: Medication[]) => {
    setUserStorageItem(STORAGE_KEYS.medications, JSON.stringify(next));
  }, [setUserStorageItem]);

  const persistMedicationLogs = useCallback((next: MedicationLog[]) => {
    setUserStorageItem(STORAGE_KEYS.medicationLogs, JSON.stringify(next));
  }, [setUserStorageItem]);

  const syncMedicationStateToBackend = useCallback((nextMedications: Medication[], nextLogs: MedicationLog[]) => {
    if (!userId || !authSession?.sessionToken) return;
    void syncMedicationSnapshot(nextMedications, nextLogs).catch((error) => {
      console.warn('[MedicationSync] Snapshot sync failed', {
        message: error instanceof Error ? error.message : String(error)
      });
      void queueHealthEvent({
        userId,
        clientId,
        onboarding,
        eventType: 'medication_snapshot',
        eventSource: 'mobile.medication',
        priority: 'medium',
        eventPayload: { medications: nextMedications, logs: nextLogs }
      });
    });
  }, [authSession?.sessionToken, clientId, onboarding, userId]);

  const persistCycleLogs = useCallback((next: CycleLog[]) => {
    setUserStorageItem(STORAGE_KEYS.cycleLogs, JSON.stringify(next));
  }, [setUserStorageItem]);

  const persistCycleNotificationSettings = useCallback((next: CycleNotificationSettings) => {
    setUserStorageItem(STORAGE_KEYS.cycleNotificationSettings, JSON.stringify(next));
  }, [setUserStorageItem]);
  const persistFamilyInvites = useCallback((next: FamilyInvite[]) => {
    setUserStorageItem(STORAGE_KEYS.familyInvites, JSON.stringify(next));
  }, [setUserStorageItem]);
  const persistFamilyConnections = useCallback((next: FamilyConnection[]) => {
    setUserStorageItem(STORAGE_KEYS.familyConnections, JSON.stringify(next));
  }, [setUserStorageItem]);
  const persistFamilyEmergencyEvents = useCallback((next: FamilyEmergencyEvent[]) => {
    setUserStorageItem(STORAGE_KEYS.familyEmergencyEvents, JSON.stringify(next));
  }, [setUserStorageItem]);

  const requestMedicationPermission = useCallback(async () => {
    const granted = await requestMedicationNotificationPermissions();
    setMedicationPermissionGranted(granted);
    setUserStorageItem(STORAGE_KEYS.medicationPermission, granted ? '1' : '0');
    return granted;
  }, [setUserStorageItem]);

  const cyclePrediction = useMemo(() => buildCyclePrediction(cycleLogs), [cycleLogs]);

  const requestCyclePermission = useCallback(async () => {
    const granted = await requestMedicationNotificationPermissions();
    setCyclePermissionGranted(granted);
    setUserStorageItem(STORAGE_KEYS.cyclePermission, granted ? '1' : '0');
    return granted;
  }, [setUserStorageItem]);

  const updateCycleNotificationSettings = useCallback<AppContextValue['updateCycleNotificationSettings']>(
    async (patch) => {
      const next = { ...cycleNotificationSettings, ...patch };
      if (next.notificationIds.length > 0) {
        await clearCycleNotifications(next.notificationIds);
      }
      let notificationIds: string[] = [];
      if (next.enabled && cyclePermissionGranted) {
        notificationIds = await scheduleCycleNotifications({
          reminderTime24h: next.reminderTime24h,
          prediction: cyclePrediction
        });
      }
      const hydrated = { ...next, notificationIds };
      setCycleNotificationSettings(hydrated);
      persistCycleNotificationSettings(hydrated);
    },
    [cycleNotificationSettings, cyclePermissionGranted, cyclePrediction, persistCycleNotificationSettings]
  );

  const logCycleForDate = useCallback<AppContextValue['logCycleForDate']>(
    async (input) => {
      const day = new Date(input.dateISO);
      const normalizedISO = new Date(day.getFullYear(), day.getMonth(), day.getDate()).toISOString();
      const now = new Date().toISOString();
      setCycleLogs((previous) => {
        const existing = previous.find((log) => toDayKey(log.dateISO) === toDayKey(normalizedISO));
        const nextLog: CycleLog = existing
          ? { ...existing, ...input, dateISO: normalizedISO, updatedAtISO: now }
          : { ...input, id: `cycle-${Date.now()}`, dateISO: normalizedISO, createdAtISO: now, updatedAtISO: now };
        const next = [nextLog, ...previous.filter((log) => toDayKey(log.dateISO) !== toDayKey(normalizedISO))].slice(0, 800);
        persistCycleLogs(next);
        return next;
      });
      if (userId) {
        void queueHealthEvent({
          userId,
          clientId,
          onboarding,
          eventType: 'cycle_logged',
          eventSource: 'mobile.cycle',
          eventPayload: {
            dateISO: normalizedISO,
            periodStarted: input.periodStarted,
            periodEnded: input.periodEnded,
            flow: input.flow ?? null,
            symptoms: input.symptoms,
            mood: input.mood ?? null,
            energy: input.energy ?? null,
            notes: input.notes ?? ''
          },
          priority: 'medium'
        });
      }
    },
    [clientId, onboarding, persistCycleLogs, userId]
  );

  const getCycleDaySnapshot = useCallback<AppContextValue['getCycleDaySnapshot']>(
    (dateISO) => {
      const dayKey = toDayKey(dateISO);
      const log = cycleLogs.find((item) => toDayKey(item.dateISO) === dayKey) ?? null;
      const phase = getPhaseForDate(cycleLogs, dateISO, cyclePrediction);
      const isPeriodDay = Boolean(log?.flow || log?.periodStarted);
      const isPredictedFertile =
        Boolean(cyclePrediction.predictedFertileStartISO) &&
        Boolean(cyclePrediction.predictedFertileEndISO) &&
        toDayKey(dateISO) >= toDayKey(cyclePrediction.predictedFertileStartISO ?? dateISO) &&
        toDayKey(dateISO) <= toDayKey(cyclePrediction.predictedFertileEndISO ?? dateISO);
      const isPredictedOvulation =
        Boolean(cyclePrediction.predictedOvulationISO) &&
        toDayKey(dateISO) === toDayKey(cyclePrediction.predictedOvulationISO ?? dateISO);

      return { phase, isPeriodDay, isPredictedFertile, isPredictedOvulation, log };
    },
    [cycleLogs, cyclePrediction]
  );

  const getCycleInsights = useCallback<AppContextValue['getCycleInsights']>(
    () => ({
      averageCycleLengthDays: cyclePrediction.averageCycleLengthDays,
      averagePeriodDurationDays: cyclePrediction.averagePeriodDurationDays,
      confidence: cyclePrediction.confidence,
      consistencyScore: cyclePrediction.consistencyScore,
      commonSymptoms: getMostCommonSymptoms(cycleLogs)
    }),
    [cycleLogs, cyclePrediction]
  );

  useEffect(() => {
    const syncCycleNotifications = async () => {
      if (!cycleNotificationSettings.enabled || !cyclePermissionGranted) return;
      const ids = await scheduleCycleNotifications({
        reminderTime24h: cycleNotificationSettings.reminderTime24h,
        prediction: cyclePrediction
      });
      if (cycleNotificationSettings.notificationIds.length > 0) {
        await clearCycleNotifications(cycleNotificationSettings.notificationIds);
      }
      const next = { ...cycleNotificationSettings, notificationIds: ids };
      setCycleNotificationSettings(next);
      persistCycleNotificationSettings(next);
    };
    syncCycleNotifications();
    // intentionally track cycle prediction and reminder time changes
  }, [cyclePrediction, cyclePermissionGranted, cycleNotificationSettings.enabled, cycleNotificationSettings.reminderTime24h]);

  const generateFamilyInvite = useCallback<AppContextValue['generateFamilyInvite']>(
    (prefix = 'FIT') => {
      const now = new Date();
      const invite: FamilyInvite = {
        code: generateInviteCode(prefix),
        createdAtISO: now.toISOString(),
        expiresAtISO: new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7).toISOString(),
        createdByUserId: userId,
        usedByUserId: null,
        revoked: false
      };
      setFamilyInvites((previous) => {
        const next = [invite, ...previous].slice(0, 40);
        persistFamilyInvites(next);
        return next;
      });
      return invite;
    },
    [persistFamilyInvites]
  );

  const requestFamilyConnection = useCallback<AppContextValue['requestFamilyConnection']>(
    ({ code, memberName, relationship, visibilityLevel = 'basic_support', contactMethod, contactValue }) => {
      const normalized = normalizeInviteCode(code);
      if (!validateInviteCode(normalized)) return { ok: false, reason: 'Invalid invite code format.' };
      const invite = familyInvites.find((item) => item.code === normalized && !item.revoked);
      if (!invite) return { ok: false, reason: 'Invite code not found or expired.' };
      if (new Date(invite.expiresAtISO).getTime() < Date.now()) return { ok: false, reason: 'Invite code expired.' };
      if (familyConnections.some((item) => item.inviteCode === normalized && item.status !== 'disconnected')) {
        return { ok: false, reason: 'Connection request already exists.' };
      }

      const now = new Date().toISOString();
      const connection: FamilyConnection = {
        id: `fam-${Date.now()}`,
        memberName: memberName.trim() || 'Family Member',
        relationship,
        role: 'connected_member',
        status: 'pending_outgoing',
        inviteCode: normalized,
        permissions: defaultFamilyPermissions(),
        visibilityLevel,
        contactMethod,
        contactValue,
        sharingPaused: false,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        lastCheckInISO: null,
        createdAtISO: now,
        updatedAtISO: now
      };
      setFamilyConnections((previous) => {
        const next = [connection, ...previous];
        persistFamilyConnections(next);
        return next;
      });
      return { ok: true, connectionId: connection.id };
    },
    [familyConnections, familyInvites, persistFamilyConnections]
  );

  const approveFamilyConnection = useCallback<AppContextValue['approveFamilyConnection']>(
    (connectionId, permissions) => {
      setFamilyConnections((previous) => {
        const next = previous.map((item) =>
          item.id === connectionId ? { ...item, status: 'connected' as const, permissions, updatedAtISO: new Date().toISOString() } : item
        );
        persistFamilyConnections(next);
        return next;
      });
    },
    [persistFamilyConnections]
  );

  const rejectFamilyConnection = useCallback<AppContextValue['rejectFamilyConnection']>(
    (connectionId) => {
      setFamilyConnections((previous) => {
        const next = previous.map((item) =>
          item.id === connectionId ? { ...item, status: 'rejected' as const, updatedAtISO: new Date().toISOString() } : item
        );
        persistFamilyConnections(next);
        return next;
      });
    },
    [persistFamilyConnections]
  );

  const updateFamilyPermissions = useCallback<AppContextValue['updateFamilyPermissions']>(
    (connectionId, permissions) => {
      setFamilyConnections((previous) => {
        const next = previous.map((item) =>
          item.id === connectionId
            ? { ...item, permissions: { ...item.permissions, ...permissions }, updatedAtISO: new Date().toISOString() }
            : item
        );
        persistFamilyConnections(next);
        return next;
      });
    },
    [persistFamilyConnections]
  );

  const setFamilySharingPaused = useCallback<AppContextValue['setFamilySharingPaused']>(
    (connectionId, paused) => {
      setFamilyConnections((previous) => {
        const next = previous.map((item) =>
          item.id === connectionId ? { ...item, sharingPaused: paused, updatedAtISO: new Date().toISOString() } : item
        );
        persistFamilyConnections(next);
        return next;
      });
    },
    [persistFamilyConnections]
  );

  const disconnectFamilyMember = useCallback<AppContextValue['disconnectFamilyMember']>(
    (connectionId) => {
      setFamilyConnections((previous) => {
        const next = previous.map((item) =>
          item.id === connectionId ? { ...item, status: 'disconnected' as const, sharingPaused: true, updatedAtISO: new Date().toISOString() } : item
        );
        persistFamilyConnections(next);
        return next;
      });
    },
    [persistFamilyConnections]
  );

  const sendFamilyPing = useCallback<AppContextValue['sendFamilyPing']>(
    async (connectionId, message) => {
      const createdAtISO = new Date().toISOString();
      const event: FamilyEmergencyEvent = {
        id: `fam-evt-${Date.now()}`,
        connectionId,
        type: 'check_in_ping',
        message,
        createdAtISO,
        delivery: 'sent'
      };
      setFamilyEmergencyEvents((previous) => {
        const next = [event, ...previous].slice(0, 200);
        persistFamilyEmergencyEvents(next);
        return next;
      });
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Family check-in sent', body: message, sound: 'default', data: { type: 'family_ping', connectionId } },
        trigger: null
      });
      if (userId) {
        void queueHealthEvent({
          userId,
          clientId,
          onboarding,
          eventType: 'family_ping_sent',
          eventSource: 'mobile.family',
          eventPayload: {
            connectionId,
            message
          }
        });
      }
    },
    [clientId, onboarding, persistFamilyEmergencyEvents, userId]
  );

  const triggerFamilySOS = useCallback<AppContextValue['triggerFamilySOS']>(
    async (connectionId, message = 'SOS: Please check in immediately.') => {
      const createdAtISO = new Date().toISOString();
      const event: FamilyEmergencyEvent = {
        id: `fam-evt-${Date.now()}`,
        connectionId,
        type: 'sos',
        message,
        createdAtISO,
        delivery: 'sent'
      };
      setFamilyEmergencyEvents((previous) => {
        const next = [event, ...previous].slice(0, 200);
        persistFamilyEmergencyEvents(next);
        return next;
      });
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Emergency alert sent', body: message, sound: 'default', data: { type: 'family_sos', connectionId } },
        trigger: null
      });
      if (userId) {
        void queueHealthEvent({
          userId,
          clientId,
          onboarding,
          eventType: 'family_sos_triggered',
          eventSource: 'mobile.family',
          eventPayload: {
            connectionId,
            message
          },
          priority: 'high',
          shouldEvaluateTicket: true
        });
      }
    },
    [clientId, onboarding, persistFamilyEmergencyEvents, userId]
  );

  const getFamilySummary = useCallback<AppContextValue['getFamilySummary']>(
    (connectionId) => {
      const connection = familyConnections.find((item) => item.id === connectionId && item.status === 'connected');
      if (!connection || connection.sharingPaused) return null;
      return buildFamilySummary({
        connection,
        medications,
        medicationLogs,
        wellness,
        checkIns
      });
    },
    [checkIns, familyConnections, medicationLogs, medications, wellness]
  );

  const addMedication = useCallback<AppContextValue['addMedication']>(
    async (input) => {
      const nowISO = new Date().toISOString();
      const medication: Medication = {
        ...input,
        id: `med-${Date.now()}`,
        createdAtISO: nowISO,
        updatedAtISO: nowISO,
        notificationIds: []
      };

      let notificationIds: string[] = [];
      if (medicationPermissionGranted) {
        notificationIds = await scheduleMedicationNotifications(medication, userId);
      }

      const withNotifications = { ...medication, notificationIds };
      setMedications((previous) => {
        const next = [withNotifications, ...previous];
        persistMedications(next);
        syncMedicationStateToBackend(next, medicationLogs);
        return next;
      });
      if (userId) {
        void queueHealthEvent({
          userId,
          clientId,
          onboarding,
          eventType: 'medication_added',
          eventSource: 'mobile.medication',
          eventPayload: {
            medicationId: medication.id,
            name: medication.name,
            schedule: medication.schedule,
            status: medication.status
          },
          priority: 'medium'
        });
      }
    },
    [clientId, medicationLogs, medicationPermissionGranted, onboarding, persistMedications, syncMedicationStateToBackend, userId]
  );

  const updateMedication = useCallback<AppContextValue['updateMedication']>(
    async (medicationId, patch) => {
      const existing = medications.find((m) => m.id === medicationId);
      if (!existing) return;

      await clearScheduledMedicationNotifications(existing.notificationIds);
      const candidate: Medication = {
        ...existing,
        ...patch,
        id: existing.id,
        updatedAtISO: new Date().toISOString(),
        notificationIds: []
      };

      const nextNotificationIds =
        medicationPermissionGranted && candidate.status === 'active' ? await scheduleMedicationNotifications(candidate, userId) : [];
      const hydrated = { ...candidate, notificationIds: nextNotificationIds };

      setMedications((previous) => {
        const next = previous.map((item) => (item.id === medicationId ? hydrated : item));
        persistMedications(next);
        syncMedicationStateToBackend(next, medicationLogs);
        return next;
      });
    },
    [medicationLogs, medicationPermissionGranted, medications, persistMedications, syncMedicationStateToBackend, userId]
  );

  const pauseMedication = useCallback<AppContextValue['pauseMedication']>(
    async (medicationId) => {
      const existing = medications.find((m) => m.id === medicationId);
      if (!existing) return;
      await clearScheduledMedicationNotifications(existing.notificationIds);
      await updateMedication(medicationId, { status: 'paused', notificationIds: [] });
    },
    [medications, updateMedication]
  );

  const deleteMedication = useCallback<AppContextValue['deleteMedication']>(
    async (medicationId) => {
      const existing = medications.find((m) => m.id === medicationId);
      if (!existing) return;
      await clearScheduledMedicationNotifications(existing.notificationIds);

      setMedications((previous) => {
        const next = previous.filter((item) => item.id !== medicationId);
        persistMedications(next);
        syncMedicationStateToBackend(next, medicationLogs.filter((item) => item.medicationId !== medicationId));
        return next;
      });
      setMedicationLogs((previous) => {
        const next = previous.filter((item) => item.medicationId !== medicationId);
        persistMedicationLogs(next);
        return next;
      });
    },
    [medicationLogs, medications, persistMedicationLogs, persistMedications, syncMedicationStateToBackend]
  );

  const markMedicationAction = useCallback<AppContextValue['markMedicationAction']>(
    async ({ medicationId, scheduledForISO, status, snoozeMinutes }) => {
      const medication = medications.find((item) => item.id === medicationId);
      if (!medication) return;

      const slot = resolveMedicationSlotForOccurrence(medication, scheduledForISO);
      const log: MedicationLog = {
        id: buildLogId(medicationId, slot, scheduledForISO),
        medicationId,
        scheduledForISO,
        status,
        actionedAtISO: new Date().toISOString(),
        snoozedUntilISO: null
      };

      if (status === 'snoozed' && snoozeMinutes) {
        const snoozedUntilISO = new Date(Date.now() + snoozeMinutes * 60_000).toISOString();
        log.snoozedUntilISO = snoozedUntilISO;
        await scheduleSnoozeNotification(medication.name, medication.id, snoozeMinutes);
      }

      setMedicationLogs((previous) => {
        const withoutSame = previous.filter((item) => !(item.medicationId === medicationId && item.scheduledForISO === scheduledForISO));
        const next = [log, ...withoutSame].slice(0, 2000);
        persistMedicationLogs(next);
        syncMedicationStateToBackend(medications, next);
        return next;
      });
      const eventTypeByStatus: Record<Extract<MedicationLogStatus, 'taken' | 'snoozed' | 'skipped'>, 'medication_taken' | 'medication_snoozed' | 'medication_skipped'> = {
        taken: 'medication_taken',
        snoozed: 'medication_snoozed',
        skipped: 'medication_skipped'
      };
      if (userId) {
        void queueHealthEvent({
          userId,
          clientId,
          onboarding,
          eventType: eventTypeByStatus[status],
          eventSource: 'mobile.medication',
          eventPayload: {
            medicationId,
            medicationName: medication.name,
            scheduledForISO,
            snoozeMinutes: snoozeMinutes ?? null,
            status
          }
        });
      }
    },
    [clientId, medications, onboarding, persistMedicationLogs, syncMedicationStateToBackend, userId]
  );

  useEffect(() => {
    if (!bootstrapped || !medicationPermissionGranted) return;

    let cancelled = false;
    const reconcile = async () => {
      await cancelAllMedicationScheduledNotifications();
      const refreshed = await Promise.all(
        medications.map(async (medication) => {
          if (medication.status !== 'active') {
            return { ...medication, notificationIds: [] };
          }
          const notificationIds = await scheduleMedicationNotifications(medication, userId);
          return { ...medication, notificationIds };
        })
      );
      if (cancelled) return;
      setMedications(refreshed);
      persistMedications(refreshed);
    };

    reconcile();
    return () => {
      cancelled = true;
    };
  }, [bootstrapped, medicationPermissionGranted, medications.length, persistMedications, userId]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response: Notifications.NotificationResponse) => {
      const action = response.actionIdentifier;
      const data = response.notification.request.content.data as { medicationId?: string; scheduledForISO?: string } | undefined;
      if (!data?.medicationId || !data?.scheduledForISO) return;

      if (action === 'TAKEN') {
        markMedicationAction({ medicationId: data.medicationId, scheduledForISO: data.scheduledForISO, status: 'taken' });
      } else if (action === 'SKIP') {
        markMedicationAction({ medicationId: data.medicationId, scheduledForISO: data.scheduledForISO, status: 'skipped' });
      } else if (action === 'SNOOZE_5') {
        markMedicationAction({ medicationId: data.medicationId, scheduledForISO: data.scheduledForISO, status: 'snoozed', snoozeMinutes: 5 });
      } else if (action === 'SNOOZE_10') {
        markMedicationAction({ medicationId: data.medicationId, scheduledForISO: data.scheduledForISO, status: 'snoozed', snoozeMinutes: 10 });
      } else if (action === 'SNOOZE_15') {
        markMedicationAction({ medicationId: data.medicationId, scheduledForISO: data.scheduledForISO, status: 'snoozed', snoozeMinutes: 15 });
      } else if (action === 'SNOOZE_30') {
        markMedicationAction({ medicationId: data.medicationId, scheduledForISO: data.scheduledForISO, status: 'snoozed', snoozeMinutes: 30 });
      }
    });
    return () => sub.remove();
  }, [markMedicationAction]);

  const getMedicationTimelineForDate = useCallback<AppContextValue['getMedicationTimelineForDate']>(
    (dateISO) => {
      const day = new Date(dateISO);
      return medications.flatMap((medication) => {
        const occurrences = getMedicationOccurrencesForDate(medication, day);
        return occurrences.map((occurrence) => {
          const scheduledForISO = occurrence.scheduledFor.toISOString();
          return {
            medication,
            scheduledForISO,
            status: getMedicationStatusForOccurrence(medication.id, scheduledForISO, medicationLogs)
          };
        });
      });
    },
    [medicationLogs, medications]
  );

  const setWellness = useCallback<React.Dispatch<React.SetStateAction<WellnessSnapshot>>>(
    (updater) => {
      setWellnessState((previous) => {
        const next = typeof updater === 'function' ? updater(previous) : updater;
        const resolved = applyMoodImpact(next, mood);
        setUserStorageItem(STORAGE_KEYS.wellness, JSON.stringify(resolved));
        const fields: Array<[keyof WellnessSnapshot, string, string]> = [
          ['hydrationLiters', 'hydration_logged', 'liters'],
          ['breathingMinutes', 'breathing_session_completed', 'minutes'],
          ['focusMinutes', 'focus_session_completed', 'minutes'],
          ['movementMinutes', 'movement_session_completed', 'minutes']
        ];
        for (const [field, eventType, unit] of fields) {
          const durationDelta = unit === 'minutes' ? Number(resolved[field]) - Number(previous[field]) : null;
          if (userId && resolved[field] !== previous[field] && (durationDelta === null || durationDelta > 0)) {
            void queueHealthEvent({
              userId,
              clientId,
              onboarding,
              eventType: eventType as 'hydration_logged' | 'breathing_session_completed' | 'focus_session_completed' | 'movement_session_completed',
              eventSource: 'mobile.tracker',
              eventPayload: {
                value: resolved[field], unit, previousValue: previous[field],
                durationMinutes: durationDelta ?? undefined,
                category: eventType.replace('_session_completed', ''),
                status: unit === 'minutes' ? 'completed' : 'logged',
                healthDay: new Date().toLocaleDateString('en-CA')
              }
            });
          }
        }
        return resolved;
      });
    },
    [clientId,mood,onboarding,setUserStorageItem,userId]
  );

  const setMoodWithImpact = useCallback<React.Dispatch<React.SetStateAction<MoodSelection | null>>>((updater) => {
    setMood((previousMood) => {
      const nextMood = typeof updater === 'function' ? updater(previousMood) : updater;
      setWellnessState((previousWellness) => applyMoodImpact(previousWellness, nextMood));
      return nextMood;
    });
  }, []);

  const submitCheckIn = useCallback<AppContextValue['submitCheckIn']>(
    async (checkIn) => {
      const nowISO = new Date().toISOString();
      const { stressLevel, ...dailyCheckInPayload } = checkIn;
      const nextCheckIn: DailyCheckIn = {
        ...dailyCheckInPayload,
        dateISO: nowISO
      };

      setCheckIns((previous) => {
        const key = toDayKey(nowISO);
        const withoutToday = previous.filter((item) => toDayKey(item.dateISO) !== key);
        const next = [...withoutToday, nextCheckIn].slice(-30);
        setUserStorageItem(STORAGE_KEYS.checkIns, JSON.stringify(next));

        const sentToday = nudges.filter((nudge) => toDayKey(nudge.scheduledAtISO) === key).length;
        const todayMeetings = 4;
        const plan = generatePriorityPlan({
          userId,
          profile: onboarding,
          checkins: next,
          todayMeetings,
          nudgesSentToday: sentToday
        });

        setPriorityPlan(plan);
        setDecisionLogs((logs) => [...logs.slice(-99), buildDecisionLog(plan, next)]);
        if (plan.suggestedNudge) {
          setNudges((previousNudges) => [...previousNudges, plan.suggestedNudge as Nudge]);
        }

        const moodMap: Record<number, MoodSelection> = {
          1: '😔',
          2: '☹️',
          3: '😐',
          4: '🙂',
          5: '😀'
        };
        const moodFromCheckIn = moodMap[dailyCheckInPayload.mood];
        setMood((_) => moodFromCheckIn);

        return next;
      });
      if (userId) {
        void queueHealthEvent({
          userId,
          clientId,
          onboarding,
          eventType: 'daily_check_in_submitted',
          eventSource: 'mobile.tracker',
          eventPayload: nextCheckIn,
          priority: dailyCheckInPayload.mood <= 2 ? 'medium' : 'low',
          shouldEvaluateTicket: dailyCheckInPayload.mood <= 2
        });
      }

      // A single subjective stress value is not a completed PSS questionnaire
      // and must never be expanded into fabricated PSS answers or physiology.
    },
    [clientId, nudges, onboarding, setUserStorageItem, userId]
  );

  const logNudgeAction = useCallback((nudgeId: string, action: NudgeAction) => {
    setDecisionLogs((previous) => [
      ...previous.slice(-99),
      {
        id: `dec-${Date.now()}`,
        createdAtISO: new Date().toISOString(),
        inputSummary: `Nudge feedback received for ${nudgeId}`,
        reasoning: `User selected ${action}.`,
        outputSummary: action === 'snoozed' ? 'Future nudge timing should be delayed.' : 'Nudge preference updated.'
      }
    ]);
  }, []);

  const hasCheckedInToday = useMemo(() => checkIns.some((item) => toDayKey(item.dateISO) === todayKey()), [checkIns]);

  const logout = useCallback(() => {
    if (authSession?.sessionToken) {
      void logoutAuthSession(authSession.sessionToken).catch(() => undefined);
    }
    clearPersistedAuth(authSession);
    setMood(null);
    setOnboardingState(null);
    setOnboardingStatus('NOT_STARTED');
    setOnboardingResumeStep('basics');
    setAssessmentState(null);
    setDevicesState([]);
    setSelectedDeviceId(null);
    // Clear only the signed-out in-memory view. The identity-scoped completion
    // marker is routing evidence for a future login and must survive logout.
    setWearableSetupCompletedState(false);
    setMedicationPermissionGranted(false);
    setCheckIns([]);
    setPriorityPlan(null);
    setDecisionLogs([]);
    setNudges([]);
    setMedications([]);
    setMedicationLogs([]);
    setCycleLogs([]);
    setCyclePermissionGranted(false);
    setCycleNotificationSettings({ enabled: false, reminderTime24h: '20:00', notificationIds: [] });
    setFamilyInvites([]);
    setFamilyConnections([]);
    setFamilyEmergencyEvents([]);
    setCanonicalProfile(null);
    setClientBootstrap(createClientBootstrapState());
    setPublishedNutritionPlan(null);
    setWellnessState(emptyWellness);
  }, [authSession, clearPersistedAuth, setSelectedDeviceId]);


  useEffect(() => {
    if (!currentStorageIdentity) {
      setHealthProfileSyncDiagnosticsState({
        status: 'synced',
        lastAttemptAt: null,
        lastSuccessAt: null,
        retryCount: 0
      });
      return;
    }
    void refreshHealthProfileSyncDiagnostics(currentStorageIdentity);
  }, [currentStorageIdentity, refreshHealthProfileSyncDiagnostics]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const transition = transitionRuntimeNetwork(runtimeNetworkStateRef.current, state);
      runtimeNetworkStateRef.current = transition.state;
      networkTypeRef.current = transition.state.transport;
      networkReachabilityRef.current = transition.state.reachability;
      if (transition.shouldRecover) void recoverPendingRuntime();
    });
    return () => unsubscribe();
  }, [recoverPendingRuntime]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !authSession) return;
      void NetInfo.fetch().then((sample) => {
        const transition = transitionRuntimeNetwork(runtimeNetworkStateRef.current, sample);
        runtimeNetworkStateRef.current = transition.state;
        networkTypeRef.current = transition.state.transport;
        networkReachabilityRef.current = transition.state.reachability;
        if (transition.state.reachability === true) void recoverPendingRuntime();
      }).catch(() => undefined);
    });
    return () => subscription.remove();
  }, [authSession, recoverPendingRuntime]);

  const value = useMemo(
    () => ({
      bootstrapped,
      clientBootstrap,
      canonicalProfile,
      onboardingStatus,
      onboardingResumeStep,
      devices,
      setDevices,
      wellness,
      setWellness,
      mood,
      setMood: setMoodWithImpact,
      onboarding,
      setOnboarding,
      assessment,
      setAssessment,
      authSession,
      isAuthenticated,
      completeAuthentication,
      markLoginPinSetupComplete,
      checkIns,
      submitCheckIn,
      hasCheckedInToday,
      priorityPlan,
      decisionLogs,
      nudges,
      logNudgeAction,
      themeMode,
      setThemeMode,
      logout,
      selectedDeviceId,
      setSelectedDeviceId,
      wearableSetupCompleted,
      setWearableSetupCompleted,
      medicationPermissionGranted,
      medications,
      medicationLogs,
      requestMedicationPermission,
      addMedication,
      updateMedication,
      pauseMedication,
      deleteMedication,
      markMedicationAction,
      getMedicationTimelineForDate,
      cycleLogs,
      cycleNotificationSettings,
      cyclePrediction,
      requestCyclePermission,
      updateCycleNotificationSettings,
      logCycleForDate,
      getCycleDaySnapshot,
      getCycleInsights,
      familyInvites,
      familyConnections,
      familyEmergencyEvents,
      generateFamilyInvite,
      requestFamilyConnection,
      approveFamilyConnection,
      rejectFamilyConnection,
      updateFamilyPermissions,
      setFamilySharingPaused,
      disconnectFamilyMember,
      sendFamilyPing,
      triggerFamilySOS,
      getFamilySummary,
      healthProfileSyncDiagnostics,
      retryPendingHealthProfileSync,
      publishedNutritionPlan,
      refreshPublishedNutritionPlan
    }),
    [
      assessment,
      authSession,
      bootstrapped,
      canonicalProfile,
      clientBootstrap,
      onboardingResumeStep,
      onboardingStatus,
      checkIns,
      decisionLogs,
      devices,
      hasCheckedInToday,
      isAuthenticated,
      completeAuthentication,
      markLoginPinSetupComplete,
      logNudgeAction,
      logout,
      markMedicationAction,
      medicationLogs,
      medicationPermissionGranted,
      medications,
      cycleLogs,
      cycleNotificationSettings,
      cyclePrediction,
      familyConnections,
      familyEmergencyEvents,
      familyInvites,
      healthProfileSyncDiagnostics,
      publishedNutritionPlan,
      mood,
      nudges,
      onboarding,
      priorityPlan,
      selectedDeviceId,
      wearableSetupCompleted,
      setAssessment,
      setDevices,
      setMoodWithImpact,
      setOnboarding,
      setSelectedDeviceId,
      setWearableSetupCompleted,
      setThemeMode,
      setWellness,
      requestMedicationPermission,
      requestCyclePermission,
      addMedication,
      updateMedication,
      pauseMedication,
      deleteMedication,
      getMedicationTimelineForDate,
      updateCycleNotificationSettings,
      logCycleForDate,
      getCycleDaySnapshot,
      getCycleInsights,
      generateFamilyInvite,
      requestFamilyConnection,
      approveFamilyConnection,
      rejectFamilyConnection,
      updateFamilyPermissions,
      setFamilySharingPaused,
      disconnectFamilyMember,
      sendFamilyPing,
      triggerFamilySOS,
      getFamilySummary,
      retryPendingHealthProfileSync,
      refreshPublishedNutritionPlan,
      submitCheckIn,
      themeMode,
      wellness
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return context;
};
