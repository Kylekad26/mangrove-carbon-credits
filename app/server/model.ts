import { readFileSync } from 'node:fs';
import type { Region } from '../shared/types.ts';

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
