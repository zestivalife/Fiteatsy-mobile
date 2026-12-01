import { calculateCoachMarkGeometry, canResolveCoachMarkGeometry } from '../src/features/discovery/geometry';

describe('circular coach-mark geometry', () => {
  it('keeps instructional copy within safe vertical bounds while allowing the circle to clip', () => {
    const result = calculateCoachMarkGeometry(
      { x: 20, y: 700, width: 60, height: 60 },
      { width: 390, height: 844 },
      { top: 47, bottom: 34 }
    );
    expect(result.spotlightRadius).toBeGreaterThan(34);
    expect(result.textTop).toBeGreaterThanOrEqual(63);
    expect(result.textTop).toBeLessThanOrEqual(630);
    expect(result.outerRadius).toBeGreaterThanOrEqual(230);
  });

  it('keeps copy inside compact safe-area bounds for a top-edge target', () => {
    const result = calculateCoachMarkGeometry(
      { x: 300, y: 48, width: 54, height: 54 },
      { width: 375, height: 667 },
      { top: 20, bottom: 0 }
    );
    expect(result.textTop).toBeGreaterThanOrEqual(36);
    expect(result.textTop + 164).toBeLessThanOrEqual(651);
    expect(result.textWidth).toBeLessThanOrEqual(327);
  });

  it('defers safely for invalid, off-screen and unsupported compact geometry', () => {
    expect(canResolveCoachMarkGeometry(
      { x: 20, y: 100, width: 100, height: 100 },
      { width: 279, height: 667 },
      { top: 20, bottom: 0 }
    )).toBe(false);
    expect(canResolveCoachMarkGeometry(
      { x: 400, y: 100, width: 40, height: 40 },
      { width: 390, height: 844 },
      { top: 47, bottom: 34 }
    )).toBe(false);
    expect(canResolveCoachMarkGeometry(
      { x: 20, y: 100, width: 100, height: 100 },
      { width: 390, height: 844 },
      { top: 47, bottom: 34 }
    )).toBe(true);
  });

  it.each([
    ['top-left', { x: 8, y: 52, width: 48, height: 48 }],
    ['top-right', { x: 334, y: 52, width: 48, height: 48 }],
    ['bottom-left', { x: 8, y: 748, width: 48, height: 48 }],
    ['bottom-right', { x: 334, y: 748, width: 48, height: 48 }]
  ])('keeps copy safe for %s targets', (_name, target) => {
    const result = calculateCoachMarkGeometry(target, { width: 390, height: 844 }, { top: 47, bottom: 34 });
    expect(result.textTop).toBeGreaterThanOrEqual(63);
    expect(result.textTop + 164).toBeLessThanOrEqual(794);
    expect(result.textWidth).toBeLessThanOrEqual(342);
  });
});
