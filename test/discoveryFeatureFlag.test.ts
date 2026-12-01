describe('contextual discovery feature flag', () => {
  const previous = process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED;

  afterEach(() => {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED;
    else process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED = previous;
    jest.resetModules();
  });

  it('is disabled by default for release safety', () => {
    delete process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED;
    jest.isolateModules(() => {
      expect(require('../src/features/discovery/featureFlag').DISCOVERY_ENGINE_ENABLED).toBe(false);
    });
  });

  it('is enabled only by the explicit approved value', () => {
    process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED = 'true';
    jest.isolateModules(() => {
      expect(require('../src/features/discovery/featureFlag').DISCOVERY_ENGINE_ENABLED).toBe(true);
    });
    process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED = 'TRUE';
    jest.isolateModules(() => {
      expect(require('../src/features/discovery/featureFlag').DISCOVERY_ENGINE_ENABLED).toBe(false);
    });
  });
});
