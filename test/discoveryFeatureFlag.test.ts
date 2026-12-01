describe('contextual discovery feature flag', () => {
  const previous = process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED;

  afterEach(() => {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED;
    else process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED = previous;
    jest.resetModules();
  });

  it('is enabled by default for the authorised candidate', () => {
    delete process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED;
    jest.isolateModules(() => {
      expect(require('../src/features/discovery/featureFlag').DISCOVERY_ENGINE_ENABLED).toBe(true);
    });
  });

  it('fails closed when independently disabled', () => {
    process.env.EXPO_PUBLIC_CONTEXTUAL_DISCOVERY_ENABLED = 'false';
    jest.isolateModules(() => {
      expect(require('../src/features/discovery/featureFlag').DISCOVERY_ENGINE_ENABLED).toBe(false);
    });
  });
});
