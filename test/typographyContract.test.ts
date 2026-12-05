import fs from 'fs';
import path from 'path';
import { typography } from '../src/design/tokens';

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

describe('Fiteatsy typography contract', () => {
  it('uses Lato for every explicit app-text font family outside protected visualisations', () => {
    const violations = runtimeSourceFiles(sourceRoot).flatMap((file) => {
      if (protectedExoVisuals.has(file)) return [];
      const source = fs.readFileSync(file, 'utf8');
      return [...source.matchAll(/fontFamily:\s*['"]([^'"]+)['"]/g)]
        .filter((match) => !match[1].startsWith('Lato_'))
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

  it('applies Lato to the explicitly authorised standard Tracker text only', () => {
    const tracker = fs.readFileSync(path.join(sourceRoot, 'screens/home/TrackerScreen.tsx'), 'utf8');
    const detail = fs.readFileSync(path.join(sourceRoot, 'screens/home/TrackerDetailScreen.tsx'), 'utf8');

    [
      "tabText: {",
      "rangeText: {",
      "pssEntryKicker: {",
      "pssEntryTitle: {",
      "curvedTabLabel: {",
      "healthPanelTitle: {",
      "recommendationTitle: {",
      "recommendationCopy: {",
      "insightTitle: {",
      "insightCopy: {"
    ].forEach((style) => expect(tracker).toContain(style));
    expect(tracker).toContain("fontFamily: 'Lato_700Bold'");
    expect(tracker).toContain("fontFamily: 'Lato_600SemiBold'");
    expect(tracker).toContain("fontFamily: 'Lato_500Medium'");
    expect(tracker).toContain("fontFamily: 'Lato_400Regular'");
    expect(detail).toContain("title: {");
    expect(detail).toContain("subtitle: {");
    expect(detail).toContain("sectionTitle: {");
    expect(detail).toContain("fontFamily: 'Lato_700Bold'");
  });

  it('defines the complete semantic Lato scale', () => {
    const roles = [
      'display', 'screenTitle', 'screenSubtitle', 'sectionTitle', 'cardTitle', 'body', 'bodyMedium',
      'bodySmall', 'subtext', 'label', 'caption', 'button', 'tab', 'badge', 'metric', 'metricSmall',
      'navigationLabel'
    ];
    roles.forEach((role) => {
      expect(typography[role]?.fontFamily).toMatch(/^Lato_/);
      expect(typography[role]?.fontSize).toBeGreaterThan(0);
      expect(typography[role]?.lineHeight).toBeGreaterThan(typography[role]?.fontSize as number);
    });
  });

  it('matches the Foundation V1 semantic type specification exactly', () => {
    expect(typography.screenTitle).toMatchObject({ fontFamily: 'Lato_600SemiBold', fontSize: 16, lineHeight: 22 });
    expect(typography.sectionTitle).toMatchObject({ fontFamily: 'Lato_600SemiBold', fontSize: 16, lineHeight: 22 });
    expect(typography.cardTitle).toMatchObject({ fontFamily: 'Lato_600SemiBold', fontSize: 14, lineHeight: 20 });
    expect(typography.body).toMatchObject({ fontFamily: 'Lato_400Regular', fontSize: 14, lineHeight: 20 });
    expect(typography.bodyMedium).toMatchObject({ fontFamily: 'Lato_500Medium', fontSize: 14, lineHeight: 20 });
    expect(typography.subtext).toMatchObject({ fontFamily: 'Lato_400Regular', fontSize: 12, lineHeight: 17 });
    expect(typography.label).toMatchObject({ fontFamily: 'Lato_500Medium', fontSize: 12, lineHeight: 17 });
    expect(typography.caption).toMatchObject({ fontFamily: 'Lato_400Regular', fontSize: 12, lineHeight: 17 });
    expect(typography.button).toMatchObject({ fontFamily: 'Lato_600SemiBold', fontSize: 16, lineHeight: 20 });
    expect(typography.tab).toMatchObject({ fontFamily: 'Lato_600SemiBold', fontSize: 14, lineHeight: 18 });
    expect(typography.badge).toMatchObject({ fontFamily: 'Lato_600SemiBold', fontSize: 11, lineHeight: 14 });
    expect(typography.metric).toMatchObject({ fontFamily: 'Lato_700Bold', fontSize: 24, lineHeight: 30 });
    expect(typography.metricSmall).toMatchObject({ fontFamily: 'Lato_600SemiBold', fontSize: 16, lineHeight: 22 });
    expect(typography.navigationLabel).toMatchObject({ fontFamily: 'Lato_500Medium', fontSize: 12, lineHeight: 15 });
  });
});
