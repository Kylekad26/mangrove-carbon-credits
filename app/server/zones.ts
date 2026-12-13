import { readFileSync } from 'node:fs';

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
