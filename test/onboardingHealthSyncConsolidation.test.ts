import fs from 'node:fs';
import path from 'node:path';
import { deriveOnboardingGate, resolveOnboardingState } from '../src/utils/onboardingGate';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('returning-user bootstrap and canonical Health Data Sync', () => {
  test('legacy materially complete profiles backfill onboarding completion', () => {
    expect(deriveOnboardingGate({
      dateOfBirthISO: '1990-01-01', gender: 'Female', heightCm: 165, currentWeightKg: 62
    })).toEqual({ status: 'COMPLETED', resumeStep: null });
  });

  test('incomplete and absent profiles remain explicitly classified', () => {
    expect(deriveOnboardingGate(null)).toEqual({ status: 'NOT_STARTED', resumeStep: 'basics' });
    expect(deriveOnboardingGate({
      dateOfBirthISO: '1990-01-01', gender: 'Female', heightCm: null, currentWeightKg: 62
    })).toEqual({ status: 'IN_PROGRESS', resumeStep: 'assessment' });
  });

  test('unknown canonical state remains unknown instead of reopening onboarding', () => {
    expect(resolveOnboardingState(undefined)).toBe('UNKNOWN');
    const context = read('src/state/AppContext.tsx');
    expect(context).not.toContain('const legacyGate = deriveOnboardingGate(normalized)');
    expect(context).toContain("setOnboardingStatus('UNKNOWN')");
    expect(context).toMatch(/const completeAuthentication[\s\S]*setOnboardingStatus\('UNKNOWN'\)/);
  });

  test('food preference failure remains optional and escapable', () => {
    const screen = read('src/screens/onboarding/FoodPreferencesScreen.tsx');
    const flow = read('src/screens/onboarding/OnboardingFoodPreferencesFlow.tsx');
    const searchPresentation = read('src/utils/foodPreferenceSearchPresentation.ts');
    expect(screen).toContain('Food preferences are temporarily unavailable. You can skip this step');
    expect(searchPresentation).toContain('Food search is temporarily unavailable. Try again');
    expect(flow).toContain('foodSearch.retryLabel');
    expect(screen).toContain('skipOptionalPreferences');
    expect(flow).toContain('title="Skip for now"');
    expect(flow).toContain('Keyboard.dismiss()');
  });

  test('completed users ignore stale onboarding runtime progress', () => {
    const splash = read('src/screens/auth/SplashScreen.tsx');
    const context = read('src/state/AppContext.tsx');
    expect(splash).toContain("if (onboardingStatus === 'COMPLETED')");
    expect(splash.indexOf("if (onboardingStatus === 'COMPLETED')")).toBeLessThan(splash.indexOf('await getOnboardingRuntimeProgress'));
    expect(splash).toContain("progress?.phase === 'connect'");
    expect(splash).toContain("if (onboardingStatus === 'UNKNOWN')");
    expect(splash).toContain("navigation.replace('Main')");
    expect(splash).toContain('if (wearableSetupCompleted)');
    expect(context).toContain("const hasCompletedAppShell = storedWearableSetupCompleted === '1'");
    expect(context.indexOf("const hasCompletedAppShell = storedWearableSetupCompleted === '1'")).toBeLessThan(
      context.indexOf('setBootstrapped(true)', context.indexOf("const hasCompletedAppShell = storedWearableSetupCompleted === '1'"))
    );
    expect(splash).not.toContain("if (isAuthenticated && onboardingStatus === 'UNKNOWN') return");
  });

  test('a legacy connect checkpoint enters Home while health sync runs in the background', () => {
    const splash = read('src/screens/auth/SplashScreen.tsx');
    const home = read('src/screens/home/HomeScreen.tsx');
    const connectBranch = splash.slice(splash.indexOf("progress?.phase === 'connect'"), splash.indexOf("progress?.phase === 'ready'"));
    expect(connectBranch).toContain("navigation.replace('Main')");
    expect(connectBranch).not.toContain("navigation.replace('HealthData'");
    expect(home).toContain('syncHealthOnHomeFocus.current({ liveOnly: true })');
  });

  test('all navigation entries use the one canonical screen', () => {
    const navigation = read('src/navigation/AppNavigation.tsx');
    const assessment = read('src/screens/onboarding/OnboardingAssessmentScreen.tsx');
    const canonical = read('src/screens/sync/CanonicalHealthDataSyncScreen.tsx');
    expect(navigation).toContain('<Stack.Screen name="HealthData" component={HealthDataScreen} />');
    expect(navigation).not.toContain('<Stack.Screen name="SyncWearable"');
    expect(assessment).toContain("navigation.navigate('HealthData', { entryContext: 'ONBOARDING' })");
    expect(navigation).toContain("from '../screens/sync/HealthDataScreen'");
    expect(canonical).toContain('useCanonicalHealthSyncCoordinator');
    expect(canonical).not.toContain('HealthDataSyncExperience');
    expect(canonical).toContain('Health connection successful');
    expect(canonical).toContain('No supported health data was available to import.');
    expect(canonical).toContain('Your connection remains active');
  });

  test('height and weight are collected once in assessment without an obsolete route', () => {
    const navigation = read('src/navigation/AppNavigation.tsx');
    const navigationTypes = read('src/navigation/types.ts');
    const basics = read('src/screens/onboarding/OnboardingBasicsScreen.tsx');
    const splash = read('src/screens/auth/SplashScreen.tsx');
    const assessment = read('src/screens/onboarding/OnboardingAssessmentScreen.tsx');
    expect(navigation).not.toContain('OnboardingAnthropometrics');
    expect(navigationTypes).not.toContain('OnboardingAnthropometrics');
    expect(basics).toContain("navigation.navigate('OnboardingAssessment', { startPhase: 'lifestyle' })");
    expect(splash).not.toContain("navigation.replace('OnboardingAnthropometrics')");
    expect(assessment).toContain('What is your height?');
    expect(assessment).toContain('What is your weight?');
  });

  test('setup later is governed by entry context, not connection state', () => {
    const experience = read('src/screens/sync/CanonicalHealthDataSyncScreen.tsx');
    expect(experience).toContain("route.params?.entryContext==='ONBOARDING'");
    expect(experience).toContain('setWearableSetupCompleted(true)');
    expect(experience).toContain("wearablePreference:connected?'sync':'later'");
  });
});
