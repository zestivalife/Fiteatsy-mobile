import { readFileSync } from 'fs';
import { join } from 'path';

const source = readFileSync(join(process.cwd(), 'src/components/MindCheckInSheet.tsx'), 'utf8');

describe('Mind Check-in presentation contract', () => {
  it('uses the shared Roboto font family without changing the existing questionnaire contract', () => {
    expect(source).toContain("fontFamily:'Roboto_700Bold'");
    expect(source).toContain("fontFamily:'Roboto_600SemiBold'");
    expect(source).toContain("fontFamily:'Roboto_400Regular'");
    expect(source).toContain('submitMindCheckIn(healthDay,answers as MindAnswers)');
    expect(source).toContain('saveMindDraft(accountId,healthDay,next)');
  });

  it('keeps the four-question progress and errors accessible', () => {
    expect(source).toContain('Question ${step + 1} of ${MIND_CHECK_IN_QUESTIONS.length}');
    expect(source).toContain('accessibilityLiveRegion="polite"');
    expect(source).toContain('accessibilityRole="radio"');
  });
});
