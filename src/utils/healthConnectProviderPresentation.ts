import type { HealthConnectProviderAvailability } from '../services/healthConnectService';

export type HealthConnectProviderGuidance = {
  title: string;
  body: string;
  actionLabel: string | null;
  action: 'STORE' | 'RECHECK' | null;
};

export const healthConnectProviderGuidance = (
  availability: HealthConnectProviderAvailability | 'CHECKING'
): HealthConnectProviderGuidance | null => {
  switch (availability) {
    case 'CHECKING':
      return {
        title: 'Checking Health Connect',
        body: 'Checking whether Health Connect is available on this Android device.',
        actionLabel: null,
        action: null
      };
    case 'INSTALL_REQUIRED':
      return {
        title: 'Install Health Connect',
        body: 'Health Connect is required on this Android device before Fiteatsy can request read-only health access.',
        actionLabel: 'Install Health Connect',
        action: 'STORE'
      };
    case 'UPDATE_REQUIRED':
      return {
        title: 'Update Health Connect',
        body: 'Health Connect needs an update before Fiteatsy can request read-only health access.',
        actionLabel: 'Update Health Connect',
        action: 'STORE'
      };
    case 'UNSUPPORTED':
      return {
        title: 'Health Connect unavailable',
        body: 'This Android device does not currently provide a compatible Health Connect provider.',
        actionLabel: null,
        action: null
      };
    case 'CHECK_FAILED':
      return {
        title: 'Could not check Health Connect',
        body: 'Check your device settings and try again. No health data has been read or changed.',
        actionLabel: 'Try Again',
        action: 'RECHECK'
      };
    case 'AVAILABLE':
      return null;
  }
};
