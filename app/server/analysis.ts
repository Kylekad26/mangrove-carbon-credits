// The estimate itself: where a site is, how much carbon it holds and how good the evidence is.
import { readFileSync } from 'node:fs';
import type { CreditScore, Region } from '../shared/types.ts';

// ── Mangrove zones ──

type Ring = [number, number][]; // [lon, lat]

export const zoneData = JSON.parse(
  readFileSync(new URL('../../data/gmw_2020.geojson', import.meta.url), 'utf8'),
);

// About 800 m of tolerance at the coastal edge.
const BUFFER_DEGREES = 0.008;

function inside(x: number, y: number, ring: Ring): boolean {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) result = !result;
  }
  return result;
}

function edgeDistance(x: number, y: number, ring: Ring): number {
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1];
    const dx = ring[i][0] - ax;
    const dy = ring[i][1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

export function findZone(lat: number, lon: number): string | null {
  for (const feature of zoneData.features) {
    const ring: Ring = feature.geometry.coordinates[0];
    if (inside(lon, lat, ring) || edgeDistance(lon, lat, ring) < BUFFER_DEGREES) {
      return feature.properties.name;
    }
  }
  return null;
}

// ── Carbon model ──

interface Tree { left: number[]; right: number[]; feature: number[]; threshold: number[]; value: number[] }

const load = (region: Region): Tree[] =>
  JSON.parse(readFileSync(new URL(`../models/${region}.json`, import.meta.url), 'utf8')).trees;

const forests: Record<Region, Tree[]> = { sundarbans: load('sundarbans'), andaman: load('andaman') };

/** Carbon density (tC/ha): the mean of the random forest's trees. */
export function predictDensity(region: Region, ndvi: number, lat: number, lon: number): number {
  // scikit-learn compares features as 32-bit floats; do the same.
  const x = [ndvi, lat, lon].map(Math.fround);
  const trees = forests[region];
  let sum = 0;
  for (const t of trees) {
    let node = 0;
    while (t.left[node] !== -1) {
      node = x[t.feature[node]] <= t.threshold[node] ? t.left[node] : t.right[node];
    }
    sum += t.value[node];
  }
  return sum / trees.length;
}

// ── Credit score ──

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
