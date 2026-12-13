import type { CreditScore } from '../shared/types.ts';

const round = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number) => Math.min(Math.max(v, 0), 1);

/** 0-100 quality score. Both regions train on formula-derived data, hence 3/15 for provenance. */
export function creditScore(input: {
  ndvi: number; density: number; cloudCover: number; confidence: number; typicalDensity: number;
}): CreditScore {
  const breakdown = {
    provenance: 3,
    location: 20,
    vegetation: round(Math.min(input.ndvi / 0.9, 1) * 20),
    carbon: round(Math.min(input.density / input.typicalDensity, 1) * 15),
    restoration: round(0.5 * 15),
    scene: round(Math.max(0, 1 - input.cloudCover / 100) * 10),
    model: round(clamp(input.confidence) * 5),
  };
  const total = round(Object.values(breakdown).reduce((a, b) => a + b, 0));
  const grade = total >= 88 ? 'AAA' : total >= 78 ? 'AA' : total >= 68 ? 'A' : total >= 58 ? 'BBB' : 'BB';
  return { total, grade, breakdown };
}
