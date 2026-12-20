/**
 * EAS Build exposes the target platform through EAS_BUILD_PLATFORM.  Expo
 * Updates synchronizes this resolved config into the committed native project
 * during generic iOS builds, so iOS must be disabled here rather than only in
 * the checked-in Expo.plist.
 */
module.exports = ({ config }) => ({
  ...config,
  updates: {
    ...config.updates,
    enabled: process.env.EAS_BUILD_PLATFORM === 'ios' ? false : config.updates.enabled
  }
});
