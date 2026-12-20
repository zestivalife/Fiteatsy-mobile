import { AppState, Platform } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  inspectHealthConnectPermissions,
  inspectHealthConnectProviderAvailability,
  type HealthConnectProviderAvailability
} from '../services/healthConnectService';

export type HealthConnectPermissionState = 'UNKNOWN' | 'REQUIRED' | 'PARTIAL' | 'GRANTED';

export type HealthConnectProviderSnapshot = {
  availability: HealthConnectProviderAvailability | 'NOT_APPLICABLE' | 'CHECKING';
  permissionState: HealthConnectPermissionState;
  checkedAtISO: string | null;
};

const initialSnapshot: HealthConnectProviderSnapshot = {
  availability: Platform.OS === 'android' ? 'CHECKING' : 'NOT_APPLICABLE',
  permissionState: 'UNKNOWN',
  checkedAtISO: null
};

const resolvePermissionState = (grantedCount: number, requestedCount: number): HealthConnectPermissionState => {
  if (grantedCount <= 0) return 'REQUIRED';
  return grantedCount < requestedCount ? 'PARTIAL' : 'GRANTED';
};

/**
 * Read-only Android provider discovery for presentation. It is intentionally
 * separate from the canonical sync coordinator so checking a provider never
 * starts a health read, queue upload, or permission prompt.
 */
export const useHealthConnectProviderAvailability = () => {
  const [snapshot, setSnapshot] = useState<HealthConnectProviderSnapshot>(initialSnapshot);

  const refresh = useCallback(async () => {
    if (Platform.OS !== 'android') {
      setSnapshot({ availability: 'NOT_APPLICABLE', permissionState: 'UNKNOWN', checkedAtISO: new Date().toISOString() });
      return;
    }
    const availability = await inspectHealthConnectProviderAvailability();
    if (availability !== 'AVAILABLE') {
      setSnapshot({ availability, permissionState: 'UNKNOWN', checkedAtISO: new Date().toISOString() });
      return;
    }
    try {
      const permissions = await inspectHealthConnectPermissions();
      setSnapshot({
        availability,
        permissionState: resolvePermissionState(permissions.grantedCount, permissions.requestedCount),
        checkedAtISO: new Date().toISOString()
      });
    } catch {
      setSnapshot({ availability: 'CHECK_FAILED', permissionState: 'UNKNOWN', checkedAtISO: new Date().toISOString() });
    }
  }, []);

  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  return { ...snapshot, refresh };
};
