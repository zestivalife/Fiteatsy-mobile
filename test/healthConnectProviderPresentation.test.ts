jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 35 } }));
jest.mock('react-native-health-connect', () => ({
  SdkAvailabilityStatus: {
    SDK_UNAVAILABLE: 1,
    SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
    SDK_AVAILABLE: 3
  }
}));

import { resolveHealthConnectProviderAvailability } from '../src/services/healthConnectService';
import { healthConnectProviderGuidance } from '../src/utils/healthConnectProviderPresentation';

describe('Health Connect provider presentation', () => {
  it('distinguishes the existing native provider availability outcomes without starting a sync', () => {
    expect(resolveHealthConnectProviderAvailability(3, 35)).toBe('AVAILABLE');
    expect(resolveHealthConnectProviderAvailability(2, 35)).toBe('UPDATE_REQUIRED');
    expect(resolveHealthConnectProviderAvailability(1, 26)).toBe('INSTALL_REQUIRED');
    expect(resolveHealthConnectProviderAvailability(1, 25)).toBe('UNSUPPORTED');
    expect(resolveHealthConnectProviderAvailability(99, 35)).toBe('CHECK_FAILED');
  });

  it('gives only truthful install, update, retry, and compatibility guidance', () => {
    expect(healthConnectProviderGuidance('AVAILABLE')).toBeNull();
    expect(healthConnectProviderGuidance('INSTALL_REQUIRED')).toMatchObject({ action: 'STORE', actionLabel: 'Install Health Connect' });
    expect(healthConnectProviderGuidance('UPDATE_REQUIRED')).toMatchObject({ action: 'STORE', actionLabel: 'Update Health Connect' });
    expect(healthConnectProviderGuidance('UNSUPPORTED')).toMatchObject({ action: null, actionLabel: null });
    expect(healthConnectProviderGuidance('CHECK_FAILED')).toMatchObject({ action: 'RECHECK', actionLabel: 'Try Again' });
  });
});
