import { calculateCoachMarkGeometry } from '../src/features/discovery/geometry';

describe('circular coach-mark geometry', () => {
  it('keeps instructional copy within safe vertical bounds while allowing the circle to clip', () => {
    const result = calculateCoachMarkGeometry(
      { x: 20, y: 700, width: 60, height: 60 },
      { width: 390, height: 844 },
      { top: 47, bottom: 34 }
    );
    expect(result.spotlightRadius).toBeGreaterThan(34);
    expect(result.textTop).toBeGreaterThanOrEqual(63);
    expect(result.textTop).toBeLessThanOrEqual(644);
    expect(result.outerRadius).toBeGreaterThanOrEqual(230);
  });

  it('keeps copy inside compact safe-area bounds for a top-edge target', () => {
    const result = calculateCoachMarkGeometry(
      { x: 300, y: 48, width: 54, height: 54 },
      { width: 375, height: 667 },
      { top: 20, bottom: 0 }
    );
    expect(result.textTop).toBeGreaterThanOrEqual(36);
    expect(result.textTop + 150).toBeLessThanOrEqual(651);
    expect(result.textWidth).toBeLessThanOrEqual(327);
  });
});
