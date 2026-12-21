import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  Stop: 'Stop',
  Text: 'SvgText'
}));

import { getZestivaGradientCoordinates } from '../src/components/ZestivaWordmark';

const source = fs.readFileSync(
  path.join(process.cwd(), 'src/screens/auth/SplashScreen.tsx'),
  'utf8'
);
const wordmark = fs.readFileSync(
  path.join(process.cwd(), 'src/components/ZestivaWordmark.tsx'),
  'utf8'
);
const appConfig = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'app.json'), 'utf8')
);
const frozenBridgePlugin = fs.readFileSync(
  path.join(process.cwd(), 'plugins/withFrozenSplashBridge.js'),
  'utf8'
);
const iosLaunchScreen = fs.readFileSync(
  path.join(process.cwd(), 'ios/Fiteatsy/SplashScreen.storyboard'),
  'utf8'
);
const androidLaunchBackground = fs.readFileSync(
  path.join(
    process.cwd(),
    'android/app/src/main/res/drawable/ic_launcher_background.xml'
  ),
  'utf8'
);
const androidStyles = fs.readFileSync(
  path.join(process.cwd(), 'android/app/src/main/res/values/styles.xml'),
  'utf8'
);
const androidColors = fs.readFileSync(
  path.join(process.cwd(), 'android/app/src/main/res/values/colors.xml'),
  'utf8'
);
const iosUpdatesConfig = fs.readFileSync(
  path.join(process.cwd(), 'ios/Fiteatsy/Supporting/Expo.plist'),
  'utf8'
);
const androidManifest = fs.readFileSync(
  path.join(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
  'utf8'
);
const appNavigation = fs.readFileSync(
  path.join(process.cwd(), 'src/navigation/AppNavigation.tsx'),
  'utf8'
);
const podfileLock = fs.readFileSync(
  path.join(process.cwd(), 'ios/Podfile.lock'),
  'utf8'
);

describe('cinematic app intro contract', () => {
  it('layers the hosted splash video below an exact black overlay and the type-rendered wordmark', () => {
    const videoDirectory = path.join(process.cwd(), 'src/assets/videos');

    expect(source).toContain('ZestivaWordmark');
    expect(source).toContain("from 'expo-video'");
    expect(source).toContain("const SPLASH_BACKGROUND_VIDEO = 'https://zestiva.life/Splash.mp4'");
    expect(source).not.toMatch(/assets\/videos/);
    expect(source).toContain('<VideoView');
    expect(source).toContain('contentFit="cover"');
    expect(source).toContain('surfaceType="textureView"');
    expect(source).toContain("backgroundColor: 'rgba(0, 0, 0, 0.7)'");
    expect(source.indexOf('<VideoView')).toBeLessThan(source.indexOf('styles.videoOverlay'));
    expect(source.indexOf('styles.videoOverlay')).toBeLessThan(source.indexOf('<ZestivaWordmark'));
    const bundledVideoFiles = fs.existsSync(videoDirectory)
      ? fs.readdirSync(videoDirectory).filter((filename) => filename.endsWith('.mp4'))
      : [];
    expect(bundledVideoFiles).toHaveLength(0);
    expect(source).toContain("backgroundColor: '#000000'");
  });

  it('enforces minimum display, timeout fallback, cleanup, and reduced motion', () => {
    expect(source).toContain('SPLASH_MIN_DURATION_MS = 3_500');
    expect(source).toContain('SPLASH_MAX_DURATION_MS = 10_000');
    expect(source).toContain('AccessibilityInfo.isReduceMotionEnabled()');
    expect(source).toContain('clearTimeout(minimumDurationTimer)');
    expect(source).toContain('clearTimeout(maximumDurationTimer)');
    expect(source).toContain('const [baumansLoaded] = useFonts(baumansFontAssets);');
    expect(source).toContain('const wordmarkReady = baumansLoaded && motionPreferenceResolved;');
    expect(source).toContain('if (!wordmarkReady) return undefined;');
    expect(source).toContain('{wordmarkReady ? <ZestivaWordmark');
    expect(source).toContain("player.addListener('statusChange'");
    expect(source).toContain("if (status === 'error') setVideoFailed(true);");
    expect(source).toContain('if (!motionPreferenceResolved || reducedMotion || videoFailed)');
    expect(source).toContain('player.pause();');
    expect(source).not.toContain('return () => player.pause()');
  });

  it('preserves every canonical post-startup route', () => {
    for (const route of [
      'SignIn',
      'FoodPreferences',
      'OnboardingAssessment',
      'OnboardingBasics',
      'Main'
    ]) {
      expect(source).toContain(`navigation.replace('${route}'`);
    }
    expect(source).not.toContain("navigation.replace('HealthData'");
  });

  it('keeps the native bootstrap unbranded and black before JavaScript branding', () => {
    expect(appConfig.expo.splash).toEqual({
      resizeMode: 'contain',
      backgroundColor: '#000000'
    });
    expect(iosLaunchScreen).not.toContain('SplashScreenLegacy');
    expect(iosLaunchScreen).not.toContain('<imageView');
    expect(iosLaunchScreen).not.toContain('<image ');
    expect(iosLaunchScreen).toContain('alpha="1.000" white="0.000"');
    expect(androidLaunchBackground).not.toContain('splashscreen_logo');
    expect(androidLaunchBackground).toContain('@color/splashscreen_background');
    expect(androidStyles).toContain(
      '<item name="android:windowBackground">@drawable/ic_launcher_background</item>'
    );
    expect(androidColors).toContain(
      '<color name="splashscreen_background">#000000</color>'
    );
    expect(appConfig.expo.plugins).toContain('./plugins/withFrozenSplashBridge');
    expect(frozenBridgePlugin).toContain('IOS_STORYBOARD');
    expect(frozenBridgePlugin).toContain('ANDROID_BLACK_BACKGROUND');
  });

  it('quarantines every prohibited legacy launch asset from active source paths', () => {
    for (const relativePath of [
      'src/assets/splash.png',
      'android/app/src/main/res/drawable-mdpi/splashscreen_logo.png',
      'android/app/src/main/res/drawable-hdpi/splashscreen_logo.png',
      'android/app/src/main/res/drawable-xhdpi/splashscreen_logo.png',
      'android/app/src/main/res/drawable-xxhdpi/splashscreen_logo.png',
      'android/app/src/main/res/drawable-xxxhdpi/splashscreen_logo.png'
    ]) {
      expect(fs.existsSync(path.join(process.cwd(), relativePath))).toBe(false);
    }
  });

  it('uses one local, animated pastel gradient across the stationary Zestiva LIFE wordmark', () => {
    const font = fs.readFileSync(path.join(process.cwd(), 'src/assets/fonts/Baumans-Regular.ttf'));
    const licence = fs.readFileSync(path.join(process.cwd(), 'src/assets/fonts/Baumans-OFL.txt'), 'utf8');
    expect(crypto.createHash('sha256').update(font).digest('hex')).toBe(
      'fc224bf301c1c9204ab89fff5a8962472aea25af01a20223d8fe2aa69d06d6b9'
    );
    expect(licence).toContain('SIL OPEN FONT LICENSE');
    expect(wordmark).toContain("id=\"zestivaLifePastelGradient\"");
    expect(wordmark).toContain('ZESTIVA_GRADIENT_LOOP_MS = 5_000');
    expect(wordmark).toContain('Animated.loop');
    expect(wordmark).toContain('animation.stop()');
    expect(wordmark).toContain('progress.addListener');
    expect(wordmark).toContain('progress.removeListener(listenerId)');
    expect(wordmark).toContain('fontFamily={baumansFontFamilies.regular}');
    expect(wordmark).toContain('Zestiva');
    expect(wordmark).toContain('LIFE');
    for (const color of ['#FFB5C5', '#FFD0B0', '#FFF0B5', '#B9EFD0', '#B8E5FA', '#C5C4FA', '#E6C2F5']) {
      expect(wordmark).toContain(color);
    }
  });

  it('executes the non-degenerate triangular gradient coordinates over one five-second cycle', () => {
    const topCentre = getZestivaGradientCoordinates(0);
    const bottomRight = getZestivaGradientCoordinates(1 / 3);
    const bottomLeft = getZestivaGradientCoordinates(2 / 3);
    const complete = getZestivaGradientCoordinates(1);

    expect(topCentre).toEqual({ x1: 180, y1: 0, x2: 180, y2: 108 });
    expect(bottomRight).toEqual({ x1: 360, y1: 108, x2: 0, y2: 0 });
    expect(bottomLeft).toEqual({ x1: 0, y1: 108, x2: 360, y2: 0 });
    expect(complete).toEqual(topCentre);
    [topCentre, bottomRight, bottomLeft].forEach(({ x1, y1, x2, y2 }) => {
      expect(x1 === x2 && y1 === y2).toBe(false);
    });
  });

  it('starts the minimum visible duration only after Baumans is ready', () => {
    const minimumDurationEffect = source.slice(
      source.indexOf('useEffect(() => {\n    if (!wordmarkReady) return undefined;'),
      source.indexOf('useEffect(() => {\n    const maximumDurationTimer')
    );

    expect(minimumDurationEffect).toContain('setMinimumDurationElapsed(true);');
    expect(minimumDurationEffect).toContain('requestExit(false);');
    expect(minimumDurationEffect).toContain('clearTimeout(minimumDurationTimer)');
    expect(minimumDurationEffect).not.toContain('maximumDurationTimer');
  });

  it('pins native production builds to the production OTA channel', () => {
    expect(iosUpdatesConfig).toContain('<key>EXUpdatesRequestHeaders</key>');
    expect(iosUpdatesConfig).toContain('<key>expo-channel-name</key>');
    expect(iosUpdatesConfig).toContain('<string>production</string>');
    expect(androidManifest).toContain(
      'expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY'
    );
    expect(androidManifest).toContain(
      '{&quot;expo-channel-name&quot;:&quot;production&quot;}'
    );
  });

  it('keeps the canonical bounded splash first', () => {
    expect(appNavigation).toContain('initialRouteName="Splash"');
    expect(appNavigation.match(/<Stack\.Screen name="Splash"/g)).toHaveLength(1);
    expect(podfileLock).toContain('ExpoModulesCore');
    expect(appConfig.expo.runtimeVersion).toBe('1.0.0-native-20260825-health-connect-d2');
  });
});
