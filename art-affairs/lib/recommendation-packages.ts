export const recommendationPackages = {
  "stress-buster": { name: "Stress Buster Package", discountPercent: 10 },
  "express-yourself": { name: "Express Yourself Package", discountPercent: 10 },
  "slow-down": { name: "Slow Down Package", discountPercent: 10 },
  "learn-something": { name: "Creative Confidence Package", discountPercent: 10 },
  "meet-connect": { name: "Create Together Package", discountPercent: 10 },
  "have-fun": { name: "Play With Colour Package", discountPercent: 10 },
} as const;
export type RecommendationPackageId = keyof typeof recommendationPackages;
export function getRecommendationPackage(value?: string) { return value && value in recommendationPackages ? recommendationPackages[value as RecommendationPackageId] : null; }
export function packageIdForMood(mood: string): RecommendationPackageId { return ({ stress: "stress-buster", express: "express-yourself", calm: "slow-down", learn: "learn-something", social: "meet-connect", play: "have-fun" } as Record<string, RecommendationPackageId>)[mood] || "learn-something"; }
export function discountedCents(amount: number, discountPercent: number) { return Math.round(amount * (100 - discountPercent) / 100); }
