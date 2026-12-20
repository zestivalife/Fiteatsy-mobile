import fs from 'fs';
import path from 'path';
import React from 'react';
import { getThemeColors, typography } from '../src/design/tokens';

let mockFontState: [boolean, Error | null] = [false, null];
let mockThemeMode: 'light' | 'dark' = 'dark';
const mockText = () => null;
const mockTextInput = () => null;

jest.mock('expo-font', () => ({ useFonts: () => mockFontState }));
jest.mock('react-native', () => ({ Text: mockText, TextInput: mockTextInput }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@expo/vector-icons/Ionicons', () => ({ __esModule: true, default: { font: {} } }));
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ __esModule: true, default: { font: {} } }));
jest.mock('@expo-google-fonts/exo', () => ({
  Exo_400Regular: 1,
  Exo_500Medium: 2,
  Exo_600SemiBold: 3,
  Exo_700Bold: 4
}));
jest.mock('../src/navigation/AppNavigation', () => ({ AppNavigation: () => null }));
jest.mock('../src/state/AppContext', () => ({
  AppProvider: ({ children }: { children: React.ReactNode }) => children,
  useAppContext: () => ({ themeMode: mockThemeMode })
}));
jest.mock('../src/services/canonicalHealthSyncCoordinator', () => ({
  CanonicalHealthSyncProvider: ({ children }: { children: React.ReactNode }) => children
}));
jest.mock('../src/services/wearableBackgroundSync', () => ({}));

const sourceRoot = path.resolve(__dirname, '../src');
const protectedExoVisuals = new Set([
  path.join(sourceRoot, 'screens/home/HomeScreen.tsx'),
  path.join(sourceRoot, 'screens/home/TrackerScreen.tsx'),
  path.join(sourceRoot, 'screens/home/TrackerDetailScreen.tsx')
]);

const runtimeSourceFiles = (directory: string): string[] => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const target = path.join(directory, entry.name);
  if (entry.isDirectory()) return runtimeSourceFiles(target);
  return /\.(ts|tsx)$/.test(entry.name) ? [target] : [];
});

describe('Zestiva typography contract', () => {
  beforeEach(() => {
    jest.resetModules();
    mockFontState = [false, null];
    mockThemeMode = 'dark';
    (mockText as typeof mockText & { defaultProps?: unknown }).defaultProps = undefined;
    (mockTextInput as typeof mockTextInput & { defaultProps?: unknown }).defaultProps = undefined;
  });

  it('coordinates global typography only after Roboto registration, preserves explicit visual fonts, and fails open on a registration error', () => {
    const app = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');

    expect(app).toContain('const [fontsLoaded, fontError] = useFonts({');
    expect(app).toContain('if (!fontsLoaded) return;');
    expect(app).toContain('if (fontError) {');
    expect(app).toContain("console.warn('[Typography] Roboto font registration failed");
    expect(app).toContain('if (configureGlobalTypography(palette.textPrimary)) requestTypographyRender();');
    expect(app).toContain('style: [originalTextDefaultStyle, { fontFamily: robotoFontFamilies.regular, color: textColor }]');
    expect(app).toContain('style: [originalTextInputDefaultStyle, { fontFamily: robotoFontFamilies.regular }]');
    expect(app).not.toContain('hasConfiguredGlobalFont');
    expect(app).not.toContain('if (fontsLoaded &&');
    expect(app).toContain('<Root fontsLoaded={fontsLoaded} fontError={fontError} />');
  });

  it('applies Roboto defaults after a successful registration without remounting the provider tree or accumulating defaults', () => {
    const ReactRuntime = require('react') as typeof React;
    const TestRendererRuntime = require('react-test-renderer') as typeof import('react-test-renderer');
    let App: React.ComponentType;
    let renderer: import('react-test-renderer').ReactTestRenderer;

    TestRendererRuntime.act(() => {
      App = require('../App').default;
      renderer = TestRendererRuntime.create(ReactRuntime.createElement(App));
    });
    expect((mockText as typeof mockText & { defaultProps?: unknown }).defaultProps).toBeUndefined();

    mockFontState = [true, null];
    TestRendererRuntime.act(() => renderer!.update(ReactRuntime.createElement(App!)));

    expect((mockText as typeof mockText & { defaultProps?: { style?: unknown[] } }).defaultProps?.style).toHaveLength(2);
    expect((mockTextInput as typeof mockTextInput & { defaultProps?: { style?: unknown[] } }).defaultProps?.style).toHaveLength(2);
    expect((React.createElement(mockText, {}) as React.ReactElement<{ style?: unknown }>).props.style).toEqual([
      undefined,
      { fontFamily: 'Roboto_400Regular', color: getThemeColors('dark').textPrimary }
    ]);
    expect((React.createElement(mockText, { style: { fontFamily: 'Exo_700Bold', fontSize: 24 } }) as React.ReactElement<{ style?: unknown }>).props.style).toEqual({ fontFamily: 'Exo_700Bold', fontSize: 24 });
    expect((React.createElement(mockTextInput, { style: { fontFamily: 'Roboto_700Bold', fontSize: 16 } }) as React.ReactElement<{ style?: unknown }>).props.style).toEqual({ fontFamily: 'Roboto_700Bold', fontSize: 16 });

    TestRendererRuntime.act(() => renderer!.update(ReactRuntime.createElement(App!)));
    expect((mockText as typeof mockText & { defaultProps?: { style?: unknown[] } }).defaultProps?.style).toHaveLength(2);

    mockThemeMode = 'light';
    TestRendererRuntime.act(() => renderer!.update(ReactRuntime.createElement(App!)));
    expect((React.createElement(mockText, {}) as React.ReactElement<{ style?: unknown }>).props.style).toEqual([
      undefined,
      { fontFamily: 'Roboto_400Regular', color: getThemeColors('light').textPrimary }
    ]);
    expect((mockText as typeof mockText & { defaultProps?: { style?: unknown[] } }).defaultProps?.style).toHaveLength(2);
  });

  it('does not initialise Roboto defaults when registration fails and records a safe diagnostic once', () => {
    const ReactRuntime = require('react') as typeof React;
    const TestRendererRuntime = require('react-test-renderer') as typeof import('react-test-renderer');
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFontState = [false, new Error('registration failed')];

    TestRendererRuntime.act(() => {
      const App = require('../App').default;
      TestRendererRuntime.create(ReactRuntime.createElement(App));
    });

    expect((mockText as typeof mockText & { defaultProps?: unknown }).defaultProps).toBeUndefined();
    expect((mockTextInput as typeof mockTextInput & { defaultProps?: unknown }).defaultProps).toBeUndefined();
    expect(warning).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledWith(
      '[Typography] Roboto font registration failed; continuing with the existing system-compatible text rendering.',
      'registration failed'
    );
    warning.mockRestore();
  });

  it('uses Roboto for every explicit app-text font family outside protected visualisations', () => {
    const violations = runtimeSourceFiles(sourceRoot).flatMap((file) => {
      if (protectedExoVisuals.has(file)) return [];
      const source = fs.readFileSync(file, 'utf8');
      return [...source.matchAll(/fontFamily:\s*['"]([^'"]+)['"]/g)]
        .filter((match) => !match[1].startsWith('Roboto_'))
        .map((match) => `${path.relative(sourceRoot, file)}: ${match[1]}`);
    });
    expect(violations).toEqual([]);
  });

  it('retains Exo only for the protected Star Orb and Tracker visual surfaces', () => {
    const protectedFiles = [...protectedExoVisuals].map((file) => fs.readFileSync(file, 'utf8'));
    expect(protectedFiles[0]).toContain("regular: 'Exo_400Regular'");
    expect(protectedFiles[0]).toContain("medium: 'Exo_500Medium'");
    expect(protectedFiles[0]).toContain("semiBold: 'Exo_600SemiBold'");
    expect(protectedFiles[0]).toContain("bold: 'Exo_700Bold'");
    expect(protectedFiles.slice(1).every((source) => source.includes("fontFamily: 'Exo_"))).toBe(true);
  });

  it('applies Roboto to the explicitly authorised standard Tracker text only', () => {
    const tracker = fs.readFileSync(path.join(sourceRoot, 'screens/home/TrackerScreen.tsx'), 'utf8');
    const detail = fs.readFileSync(path.join(sourceRoot, 'screens/home/TrackerDetailScreen.tsx'), 'utf8');

    [
      "tabText: {",
      "pssEntryKicker: {",
      "pssEntryTitle: {",
      "curvedTabLabel: {",
      "healthPanelTitle: {",
      "recommendationTitle: {",
      "recommendationCopy: {",
      "insightTitle: {",
      "insightCopy: {"
    ].forEach((style) => expect(tracker).toContain(style));
    expect(tracker).not.toContain("rangeText: {");
    expect(tracker).toContain("fontFamily: 'Roboto_700Bold'");
    expect(tracker).toContain("fontFamily: 'Roboto_600SemiBold'");
    expect(tracker).toContain("fontFamily: 'Roboto_500Medium'");
    expect(tracker).toContain("fontFamily: 'Roboto_400Regular'");
    expect(detail).toContain("title: {");
    expect(detail).toContain("subtitle: {");
    expect(detail).toContain("sectionTitle: {");
    expect(detail).toContain("fontFamily: 'Roboto_700Bold'");
  });

  it('defines the complete semantic Roboto scale', () => {
    const roles = [
      'display', 'screenTitle', 'screenSubtitle', 'sectionTitle', 'cardTitle', 'body', 'bodyMedium',
      'bodySmall', 'subtext', 'label', 'caption', 'button', 'tab', 'badge', 'metric', 'metricSmall',
      'navigationLabel'
    ];
    roles.forEach((role) => {
      expect(typography[role]?.fontFamily).toMatch(/^Roboto_/);
      expect(typography[role]?.fontSize).toBeGreaterThan(0);
      expect(typography[role]?.lineHeight).toBeGreaterThan(typography[role]?.fontSize as number);
    });
  });

  it('matches the Foundation V1 semantic type specification exactly', () => {
    expect(typography.screenTitle).toMatchObject({ fontFamily: 'Roboto_600SemiBold', fontSize: 16, lineHeight: 22 });
    expect(typography.sectionTitle).toMatchObject({ fontFamily: 'Roboto_600SemiBold', fontSize: 16, lineHeight: 22 });
    expect(typography.cardTitle).toMatchObject({ fontFamily: 'Roboto_600SemiBold', fontSize: 14, lineHeight: 20 });
    expect(typography.body).toMatchObject({ fontFamily: 'Roboto_400Regular', fontSize: 14, lineHeight: 20 });
    expect(typography.bodyMedium).toMatchObject({ fontFamily: 'Roboto_500Medium', fontSize: 14, lineHeight: 20 });
    expect(typography.subtext).toMatchObject({ fontFamily: 'Roboto_400Regular', fontSize: 12, lineHeight: 17 });
    expect(typography.label).toMatchObject({ fontFamily: 'Roboto_500Medium', fontSize: 12, lineHeight: 17 });
    expect(typography.caption).toMatchObject({ fontFamily: 'Roboto_400Regular', fontSize: 12, lineHeight: 17 });
    expect(typography.button).toMatchObject({ fontFamily: 'Roboto_600SemiBold', fontSize: 16, lineHeight: 20 });
    expect(typography.tab).toMatchObject({ fontFamily: 'Roboto_600SemiBold', fontSize: 14, lineHeight: 18 });
    expect(typography.badge).toMatchObject({ fontFamily: 'Roboto_600SemiBold', fontSize: 11, lineHeight: 14 });
    expect(typography.metric).toMatchObject({ fontFamily: 'Roboto_700Bold', fontSize: 24, lineHeight: 30 });
    expect(typography.metricSmall).toMatchObject({ fontFamily: 'Roboto_600SemiBold', fontSize: 16, lineHeight: 22 });
    expect(typography.navigationLabel).toMatchObject({ fontFamily: 'Roboto_500Medium', fontSize: 12, lineHeight: 15 });
  });
});
