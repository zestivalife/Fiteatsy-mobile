import fs from 'node:fs';
import path from 'node:path';

const read = (relativePath: string) =>
  fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');

describe('Zestiva frontend brand identity', () => {
  it('updates customer-facing display names without changing technical identities', () => {
    const config = JSON.parse(read('app.json'));
    const iosInfo = read('ios/Fiteatsy/Info.plist');
    const androidStrings = read('android/app/src/main/res/values/strings.xml');

    expect(config.expo.name).toBe('Zestiva');
    expect(config.expo.slug).toBe('fiteatsy-health-app');
    expect(config.expo.ios.bundleIdentifier).toBe('com.fiteatsy.health');
    expect(config.expo.android.package).toBe('com.fiteatsy.health');
    expect(config.expo.runtimeVersion).toBe('1.0.0-native-20260825-health-connect-d2');
    expect(config.expo.updates.url).toBe('https://u.expo.dev/70254234-571c-4351-87d9-33e8f851dde1');
    expect(iosInfo).toContain('<string>Zestiva</string>');
    expect(iosInfo).toContain('<string>com.fiteatsy.health</string>');
    expect(androidStrings).toContain('<string name="app_name">Zestiva</string>');
  });

  it('loads Baumans only as a locally bundled brand font while retaining Roboto defaults', () => {
    const fonts = read('src/design/fonts.ts');
    const app = read('App.tsx');
    const wordmark = read('src/components/ZestivaWordmark.tsx');

    expect(fonts).toContain("Baumans_400Regular: require('../assets/fonts/Baumans-Regular.ttf')");
    expect(fonts).toContain("Roboto_400Regular: require('../assets/fonts/Roboto-Regular.ttf')");
    expect(fonts).toContain("Roboto_500Medium: require('../assets/fonts/Roboto-Medium.ttf')");
    expect(fonts).toContain("Roboto_600SemiBold: require('../assets/fonts/Roboto-SemiBold.ttf')");
    expect(fonts).toContain("Roboto_700Bold: require('../assets/fonts/Roboto-Bold.ttf')");
    expect(read('src/assets/fonts/Roboto-LICENSE.txt')).toContain('Apache License');
    expect(app).toContain('...baumansFontAssets');
    expect(app).toContain('fontFamily: robotoFontFamilies.regular');
    expect(wordmark).toContain('fontFamily={baumansFontFamilies.regular}');
    expect(wordmark).toContain('MAIN_WORDMARK_LETTER_SPACING = -1');
    expect(wordmark).toContain('LIFE_WORDMARK_LETTER_SPACING = 6');
    expect(wordmark).toContain('WORDMARK_VERTICAL_SPACING = 5');
  });
});
