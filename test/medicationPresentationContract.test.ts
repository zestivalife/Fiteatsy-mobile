import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('Medication presentation contracts', () => {
  it('keeps the compact tracker tabs and dose status hierarchy readable without changing medication actions', () => {
    const screen = read('src/screens/medication/MedicationCalendarScreen.tsx');

    expect(screen).toContain("{ key: 'medications', label: 'Medications' }");
    expect(screen).toContain("{ label: 'Taken', value: counts.taken");
    expect(screen).toContain("{ label: 'Pending', value: counts.pending");
    expect(screen).toContain("{ label: 'Missed', value: counts.missed");
    expect(screen).toContain("recordMedicationStatus(nextDose, 'taken')");
    expect(screen).toContain("setSheet({ type: 'snooze'");
    expect(screen).toContain("setSheet({ type: 'skip'");
  });

  it('keeps Journey medication counters centred and screen-reader labelled without touching Star Orb styles', () => {
    const home = read('src/screens/home/HomeScreen.tsx');

    expect(home).toContain('medicationCardTitle');
    expect(home).toContain("fontFamily: 'Roboto_500Medium'");
    expect(home).toContain("fontFamily: 'Roboto_400Regular'");
    expect(home).toContain('Open medication logs.');
    expect(home).toContain("const font = {\n  regular: 'Exo_400Regular'");
    expect(home).toContain('const STAR_ORB_PATH');
  });
});
