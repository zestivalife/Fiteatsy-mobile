import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('Care health intelligence and professional communication', () => {
  test('Care replaces only the Care tab surface while preserving the existing booking route', () => {
    const navigation = read('src/navigation/AppNavigation.tsx');
    expect(navigation).toContain("import { CareScreen } from '../screens/care/CareScreen'");
    expect(navigation).toContain('<Tab.Screen name="Care" component={CareScreen} />');
    expect(navigation).toContain('<Stack.Screen name="ConsultantBooking" component={ConsultantBookingScreen} />');
    expect(navigation).toContain('<Stack.Screen name="CareMessages" component={CareMessagesScreen} />');
  });

  test('Care consumes persisted projections and preserves truthful unavailable states', () => {
    const screen = read('src/screens/care/CareScreen.tsx');
    const service = read('src/services/careService.ts');
    expect(screen).toContain('getCareOverview(period)');
    expect(screen).toContain('No available persisted score is being substituted');
    expect(screen).toContain('Recorded days only — gaps remain visible');
    expect(screen).toContain('getMySubscription()');
    expect(service).toContain('/v1/care/overview?');
    expect(service).not.toContain('calculateCanonicalHealthScoreWindow');
  });

  test('client messages use a Unicode-aware limit, explicit references, and idempotent submission', () => {
    const screen = read('src/screens/care/CareMessagesScreen.tsx');
    const service = read('src/services/careService.ts');
    expect(screen).toContain('Array.from(value.trim()).length');
    expect(screen).toContain('evidenceIds');
    expect(screen).toContain('Your words are sent only after you tap Send.');
    expect(screen).toContain('markCareMessagesRead');
    expect(screen).toContain("message.read_at ? 'Read · '");
    expect(service).toContain("retryPolicy: 'idempotent'");
    expect(service).toContain("idempotencyKey: input.idempotencyKey");
    expect(service).toContain('/care/messages/${encodeURIComponent(connectionId)}/read');
    expect(service).toContain('/care/messages/${encodeURIComponent(connectionId)}/templates');
    expect(service).toContain("'/v1/care/messages/unread'");
    expect(screen).toContain("setTimeout(refresh, 15_000)");
    expect(screen).toContain("AppState.addEventListener('change'");
  });

  test('selected Care evidence is shared as a reference only', () => {
    const detail = read('src/screens/care/CareEvidenceDetailScreen.tsx');
    expect(detail).toContain('This attaches a compact evidence reference only.');
    expect(detail).toContain("navigation.navigate('CareMessages', { evidenceIds: [evidence.id] })");
  });
});
