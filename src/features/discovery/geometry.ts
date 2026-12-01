import type { AnchorRect } from './types';

export type CoachMarkGeometry = {
  targetCenterX: number;
  targetCenterY: number;
  spotlightRadius: number;
  outerCenterX: number;
  outerCenterY: number;
  outerRadius: number;
  textWidth: number;
  textTop: number;
};

export const canResolveCoachMarkGeometry = (
  target: AnchorRect,
  viewport: { width: number; height: number },
  safeArea: { top: number; bottom: number }
) => viewport.width >= 280
  && viewport.height >= 480
  && target.width > 0
  && target.height > 0
  && target.x < viewport.width
  && target.y < viewport.height - safeArea.bottom
  && target.x + target.width > 0
  && target.y + target.height > safeArea.top;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const calculateCoachMarkGeometry = (
  target: AnchorRect,
  viewport: { width: number; height: number },
  safeArea: { top: number; bottom: number }
): CoachMarkGeometry => {
  const targetCenterX = target.x + target.width / 2;
  const targetCenterY = target.y + target.height / 2;
  const spotlightRadius = Math.max(34, Math.hypot(target.width, target.height) / 2 + 12);
  const outerRadius = clamp(Math.max(viewport.width * 0.56, 230), 230, 360);
  const preferBelow = targetCenterY < viewport.height * 0.52;
  const verticalOffset = outerRadius * 0.58;
  const outerCenterY = preferBelow ? targetCenterY + verticalOffset : targetCenterY - verticalOffset;
  const outerCenterX = clamp(targetCenterX, viewport.width * 0.22, viewport.width * 0.78);
  const safeTop = safeArea.top + 16;
  const safeBottom = viewport.height - safeArea.bottom - 16;
  const intendedTextTop = preferBelow
    ? targetCenterY + spotlightRadius + 28
    : targetCenterY - spotlightRadius - 164;
  return {
    targetCenterX,
    targetCenterY,
    spotlightRadius,
    outerCenterX,
    outerCenterY,
    outerRadius,
    textWidth: Math.min(viewport.width - 48, outerRadius * 1.35),
    textTop: clamp(intendedTextTop, safeTop, safeBottom - 164)
  };
};
