const resolveExpoConfig = require('../app.config.js') as (context: { config: Record<string, unknown> }) => Record<string, any>;
const staticConfig = require('../app.json').expo as Record<string, any>;

const resolveForPlatform = (platform: string | undefined) => {
  const previous = process.env.EAS_BUILD_PLATFORM;
  if (platform === undefined) delete process.env.EAS_BUILD_PLATFORM;
  else process.env.EAS_BUILD_PLATFORM = platform;

  try {
    return resolveExpoConfig({ config: structuredClone(staticConfig) });
  } finally {
    if (previous === undefined) delete process.env.EAS_BUILD_PLATFORM;
    else process.env.EAS_BUILD_PLATFORM = previous;
  }
};

describe('iOS EAS update packaging configuration', () => {
  it('disables Expo Updates only for iOS EAS builds while retaining the production runtime and channel', () => {
    const config = resolveForPlatform('ios');

    expect(config.updates).toEqual({
      ...staticConfig.updates,
      enabled: false
    });
    expect(config.runtimeVersion).toBe(staticConfig.runtimeVersion);
  });

  it('retains Android Expo Updates configuration', () => {
    const config = resolveForPlatform('android');

    expect(config.updates).toEqual(staticConfig.updates);
    expect(config.android).toEqual(staticConfig.android);
  });
});
