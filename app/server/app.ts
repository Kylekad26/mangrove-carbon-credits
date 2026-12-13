import { randomUUID, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { REGIONS, type Estimate } from '../shared/types.ts';
import { SiteTaken, type Chain } from './chain.ts';
import { predictDensity } from './model.ts';
import { NoImagery, type Satellite } from './satellite.ts';
import { creditScore } from './score.ts';
import { findZone, zoneData } from './zones.ts';

export type Role = 'company' | 'admin';
export interface Deps {
  satellite: Satellite;
  chain: Chain | null;
  passwords: Partial<Record<Role, string>>;
}

// Water and bare ground sit below this NDVI; vegetation sits above it.
const MIN_NDVI = 0.2;
const SESSION_MS = 8 * 60 * 60 * 1000;

class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const estimateInput = z.object({
  siteId: z.string().regex(/^[A-Z0-9-]{5,30}$/, 'Use 5-30 characters: A-Z, 0-9 and hyphens.'),
  region: z.enum(['sundarbans', 'andaman']),
  lat: z.number(),
  lon: z.number(),
  areaHectares: z.number().min(1).max(50_000),
  manualNdvi: z.number().min(-1).max(1).optional(),
});
const loginInput = z.object({ username: z.enum(['company', 'admin']), password: z.string() });
const retireInput = z.object({ amount: z.number().positive(), reason: z.string().trim().min(1).max(200) });

const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createApp({ satellite, chain, passwords }: Deps) {
  const app = express();
  app.use(express.json({ limit: '10kb' }));

  const sessions = new Map<string, { role: Role; expires: number }>();
  const estimates = new Map<string, Estimate>();
  const approving = new Set<string>();

  const session = (req: Request, ...roles: Role[]) => {
    const found = sessions.get(req.headers.authorization?.replace('Bearer ', '') ?? '');
    if (!found || found.expires < Date.now()) throw new Refused(401, 'Please sign in again.');
    if (!roles.includes(found.role)) throw new Refused(403, `Only ${roles.join(' or ')} can do this.`);
    return found;
  };
  const requireChain = () => {
    if (!chain) throw new Refused(503, 'The blockchain is not connected.');
    return chain;
  };

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', blockchain: chain !== null });
  });
  app.get('/api/zones', (_req, res) => {
    res.json(zoneData);
  });

  app.post('/api/login', (req, res) => {
    const { username, password } = loginInput.parse(req.body);
    const expected = passwords[username];
    if (!expected || !same(password, expected)) throw new Refused(401, 'Wrong username or password.');
    const token = randomUUID();
    sessions.set(token, { role: username, expires: Date.now() + SESSION_MS });
    res.json({ token, role: username });
  });

  app.post('/api/estimates', async (req, res) => {
    const { role } = session(req, 'company', 'admin');
    const input = estimateInput.parse(req.body);
    const { siteId, region, lat, lon, areaHectares } = input;
    const bounds = REGIONS[region];
    if (lat < bounds.lat[0] || lat > bounds.lat[1] || lon < bounds.lon[0] || lon > bounds.lon[1]) {
      throw new Refused(422, `That point is outside the ${bounds.name} region.`);
    }
    const zone = findZone(lat, lon);
    if (!zone) throw new Refused(422, 'That point is outside the recorded mangrove zones.');
    if (estimates.get(siteId)?.status === 'approved') {
      throw new Refused(409, 'This Site ID has already been approved.');
    }

    const reading = await satellite(lat, lon);
    const ndvi = input.manualNdvi ?? reading.ndvi;
    if (ndvi < MIN_NDVI) {
      throw new Refused(422, `NDVI ${ndvi.toFixed(2)} is below ${MIN_NDVI}: this looks like water or bare ground.`);
    }
    const carbonDensity = predictDensity(region, ndvi, lat, lon);
    const totalCarbon = carbonDensity * areaHectares;
    const andaman = region === 'andaman';
    const estimate: Estimate = {
      siteId, region, lat, lon, areaHectares, zone, ndvi,
      ndviSource: input.manualNdvi === undefined ? 'REAL' : 'MANUAL',
      sceneId: reading.sceneId,
      cloudCover: reading.cloudCover,
      carbonDensity,
      totalCarbon,
      credits: Math.floor(totalCarbon * 3.67), // tCO2e
      score: creditScore({
        ndvi, density: carbonDensity, cloudCover: reading.cloudCover,
        confidence: andaman ? 0.5 : 0.8, typicalDensity: andaman ? 196.36 : 173.34,
      }),
      company: role,
      status: 'pending',
      txHash: null,
    };
    estimates.set(siteId, estimate);
    res.status(201).json(estimate);
  });

  app.get('/api/estimates', (req, res) => {
    session(req, 'admin');
    res.json([...estimates.values()]);
  });

  app.post('/api/estimates/:siteId/approve', async (req, res) => {
    session(req, 'admin');
    const estimate = estimates.get(req.params.siteId);
    if (!estimate) throw new Refused(404, 'No estimate with that Site ID.');
    if (estimate.ndviSource !== 'REAL') {
      throw new Refused(409, 'Cannot issue credits: the NDVI was typed in, not measured by satellite.');
    }
    if (estimate.status === 'approved' || approving.has(estimate.siteId)) {
      throw new Refused(409, 'Already approved or being approved.');
    }
    const live = requireChain();
    approving.add(estimate.siteId);
    try {
      estimate.txHash = await live.approve(estimate);
      estimate.status = 'approved';
      res.json(estimate);
    } finally {
      approving.delete(estimate.siteId);
    }
  });

  app.get('/api/projects', async (_req, res) => {
    res.json(await requireChain().projects());
  });

  // Unlike the Python version, no private keys are accepted over HTTP.
  app.post('/api/retire', async (req, res) => {
    session(req, 'admin');
    const { amount, reason } = retireInput.parse(req.body);
    res.json({ txHash: await requireChain().retire(amount, reason) });
  });

  app.use('/api', () => {
    throw new Refused(404, 'Not found.');
  });

  app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
      return;
    }
    const status = error instanceof Refused ? error.status
      : error instanceof NoImagery ? 503
      : error instanceof SiteTaken ? 409
      : error.status ?? 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : error.message });
  });

  return app;
}
