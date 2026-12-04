type RegisteredHealthSyncRecovery = {
  accountId: string;
  recover: () => Promise<void>;
};

let registeredRecovery: RegisteredHealthSyncRecovery | null = null;

/**
 * Keeps runtime network recovery inside the existing AppContext lifecycle while
 * leaving the account-scoped HealthKit/Health Connect work in its coordinator.
 * Only the coordinator for the active authenticated account may be invoked.
 */
export const registerHealthSyncRuntimeRecovery = (registration: RegisteredHealthSyncRecovery) => {
  registeredRecovery = registration;
  return () => {
    if (registeredRecovery === registration) registeredRecovery = null;
  };
};

export const recoverRegisteredHealthSyncRuntime = async (accountId: string) => {
  const registration = registeredRecovery;
  if (!registration || registration.accountId !== accountId) return;
  await registration.recover();
};
