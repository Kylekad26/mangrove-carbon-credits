import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { predictDensity } from '../server/model.ts';
import { creditScore } from '../server/score.ts';
import { findZone } from '../server/zones.ts';
import fixtures from './fixtures.json';

// fixtures.json holds reference results: predictions from scikit-learn (see training/),
// zones and scores recorded from the earlier Python app.
describe('matches the reference results', () => {
  it('predicts the same carbon density', () => {
    for (const { region, x, y } of fixtures.predictions) {
      expect(predictDensity(region as 'sundarbans', x[0], x[1], x[2])).toBeCloseTo(y, 4);
    }
  });
  it('finds the same mangrove zone', () => {
    for (const { lat, lon, zone } of fixtures.zones) expect(findZone(lat, lon)).toBe(zone);
  });
  it('gives the same score', () => {
    for (const { args, total, grade } of fixtures.scores) {
      const score = creditScore({
        ndvi: args.ndvi, density: args.carbon_density, cloudCover: args.cloud_cover,
        confidence: args.model_confidence, typicalDensity: args.typology_mean,
      });
      expect(score.total).toBeCloseTo(total, 0);
      expect(score.grade).toBe(grade);
    }
  });
});

describe('API rules', () => {
  let ndvi = 0.6;
  let approvals = 0;
  const app = createApp({
    satellite: async () => ({ ndvi, sceneId: 'TEST', cloudCover: 5 }),
    chain: {
      approve: async () => `0x${++approvals}`,
      projects: async () => [],
      retire: async () => '0xr',
    },
    passwords: { company: 'c-pass', admin: 'a-pass' },
  });
  let server: ReturnType<typeof app.listen>;
  let url: string;
  const tokens: Record<string, string> = {};

  const call = async (path: string, body?: object, role?: string) => {
    const res = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[role ?? '']}` },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const site = { siteId: 'SITE-001', region: 'sundarbans', lat: 21.9497, lon: 89.1833, areaHectares: 100 };

  beforeAll(async () => {
    server = app.listen(0);
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    for (const [username, password] of [['company', 'c-pass'], ['admin', 'a-pass']]) {
      tokens[username] = (await call('/login', { username, password })).body.token;
    }
  });
  afterAll(() => void server.close());

  it('requires the right role', async () => {
    expect((await call('/estimates', site)).status).toBe(401);
    expect((await call('/estimates', undefined, 'company')).status).toBe(403);
    expect((await call('/retire', { amount: 1, reason: 'x' }, 'company')).status).toBe(403);
    expect((await call('/login', { username: 'admin', password: 'wrong' })).status).toBe(401);
  });

  it('refuses bad sites', async () => {
    expect((await call('/estimates', { ...site, lat: 23, lon: 88 }, 'company')).body.error).toMatch(/mangrove zones/);
    expect((await call('/estimates', { ...site, lat: 40 }, 'company')).body.error).toMatch(/region/);
    expect((await call('/estimates', { ...site, siteId: '<b>' }, 'company')).status).toBe(400);
    ndvi = -0.1;
    expect((await call('/estimates', site, 'company')).body.error).toMatch(/water or bare/);
    ndvi = 0.6;
  });

  it('never issues credits for typed NDVI', async () => {
    const made = await call('/estimates', { ...site, manualNdvi: 0.9 }, 'company');
    expect(made.body.ndviSource).toBe('MANUAL');
    expect((await call('/estimates/SITE-001/approve', {}, 'admin')).status).toBe(409);
    expect(approvals).toBe(0);
  });

  it('approves a measured estimate once, then locks the Site ID', async () => {
    expect((await call('/estimates', site, 'company')).status).toBe(201);
    expect((await call('/estimates/SITE-001/approve', {}, 'company')).status).toBe(403);
    expect((await call('/estimates/SITE-001/approve', {}, 'admin')).body.status).toBe('approved');
    expect((await call('/estimates/SITE-001/approve', {}, 'admin')).status).toBe(409);
    expect((await call('/estimates', site, 'company')).status).toBe(409);
    expect(approvals).toBe(1);
  });
});
