type CareRefreshListener = () => void;

const listeners = new Set<CareRefreshListener>();

/**
 * Care is a read-only projection. Domain screens call this only after their
 * own write has been acknowledged so an active Care screen can reload the
 * authoritative projection without polling or sharing local provisional data.
 */
export const notifyCareProjectionChanged = () => {
  listeners.forEach((listener) => listener());
};

export const subscribeToCareProjectionChanges = (listener: CareRefreshListener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
