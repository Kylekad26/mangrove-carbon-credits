import { fromUrl } from 'geotiff';
import proj4 from 'proj4';

const STAC = 'https://earth-search.aws.element84.com/v1/search';

export interface Reading { ndvi: number; sceneId: string; cloudCover: number }
export type Satellite = (lat: number, lon: number) => Promise<Reading>;

export class NoImagery extends Error {}

/** Mean of the 3x3 pixels around a point in a remote Sentinel-2 band. */
async function readReflectance(url: string, lat: number, lon: number): Promise<number> {
  const image = await (await fromUrl(url)).getImage();
  const epsg: number = image.getGeoKeys()!.ProjectedCSTypeGeoKey!;
  // Sentinel-2 tiles are in UTM: EPSG 326xx is north, 327xx south.
  const utm = `+proj=utm +zone=${epsg % 100}${epsg >= 32700 ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
  const [x, y] = proj4('WGS84', utm, [lon, lat]);
  const [originX, originY] = image.getOrigin();
  const [resX, resY] = image.getResolution();
  const col = Math.floor((x - originX) / resX);
  const row = Math.floor((y - originY) / resY);
  const [band] = (await image.readRasters({ window: [col - 1, row - 1, col + 2, row + 2] })) as unknown as ArrayLike<number>[];
  const values = Array.from(band);
  return values.reduce((a, b) => a + b, 0) / values.length / 10000;
}

/** NDVI from the newest readable low-cloud scene of the last 180 days. */
export const sentinel2: Satellite = async (lat, lon) => {
  const now = new Date();
  const from = new Date(now.getTime() - 180 * 864e5);
  const res = await fetch(STAC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      collections: ['sentinel-2-l2a'],
      bbox: [lon - 0.01, lat - 0.01, lon + 0.01, lat + 0.01],
      datetime: `${from.toISOString()}/${now.toISOString()}`,
      query: { 'eo:cloud_cover': { lt: 15 } },
      limit: 5,
    }),
  });
  if (!res.ok) throw new NoImagery(`Satellite search failed (${res.status}).`);
  const { features } = (await res.json()) as { features: any[] };

  for (const scene of features) {
    try {
      const [red, nir] = await Promise.all(
        ['red', 'nir'].map((band) => readReflectance(scene.assets[band].href, lat, lon)),
      );
      if (red <= 0 || nir <= 0 || red > 1 || nir > 1) continue;
      return {
        ndvi: Math.round(((nir - red) / (nir + red)) * 1e4) / 1e4,
        sceneId: scene.id,
        cloudCover: scene.properties['eo:cloud_cover'] ?? 0,
      };
    } catch (error) {
      console.warn(`Could not read scene ${scene.id}: ${(error as Error).message}`);
    }
  }
  // No made-up fallback: without a measurement there is no estimate.
  throw new NoImagery('No readable low-cloud imagery for this point in the last 180 days.');
};
