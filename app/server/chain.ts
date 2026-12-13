import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Contract, JsonRpcProvider, NonceManager, Wallet, formatEther, parseEther } from 'ethers';
import type { Estimate, Project } from '../shared/types.ts';

export class SiteTaken extends Error {}

export interface Chain {
  approve(estimate: Estimate): Promise<string>;
  projects(): Promise<Project[]>;
  retire(amount: number, reason: string): Promise<string>;
}

const toProject = (p: any): Project => ({
  siteId: p[0], owner: p[1], lat: p[2], lon: p[3], areaHectares: Number(p[4]), verified: p[5],
  carbonTons: Number(p[6]), creditsMinted: formatEther(p[7]), dataHash: p[8], timestamp: Number(p[9]),
});

export function connectChain(rpcUrl: string, privateKey: string, network: string): Chain {
  const file = new URL('../../blockchain/deployed_contracts.json', import.meta.url);
  const all = JSON.parse(readFileSync(file, 'utf8'));
  const deployed = (network === 'local' ? all.localhost ?? all.local : all[network])?.contracts;
  if (!deployed) throw new Error(`No contract deployment for network "${network}".`);

  const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
  const wallet = new Wallet(privateKey, provider);
  const signer = new NonceManager(wallet);
  const { BlueCarbonRegistry: r, CarbonCreditToken: t } = deployed;
  const registry = new Contract(r.address, r.abi, signer);
  const token = new Contract(t.address, t.abi, signer);

  // One wallet signs everything, so run writes one at a time.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job).catch((error) => {
      signer.reset();
      throw error;
    });
    queue = next.catch(() => {});
    return next;
  };
  const send = async (tx: Promise<any>) => {
    const sent = await tx;
    await sent.wait();
    return sent.hash as string;
  };

  return {
    approve: (e) =>
      serial(async () => {
        const area = Math.floor(e.areaHectares);
        try {
          await send(registry.registerProject(e.siteId, String(e.lat), String(e.lon), area));
        } catch (error) {
          signer.reset();
          // Anyone can register a site ID, so only reuse a registration that is ours and matches.
          const p = await registry.getProject(e.siteId).then(toProject);
          if (p.owner !== wallet.address || p.lat !== String(e.lat) || p.lon !== String(e.lon)
              || p.areaHectares !== area || p.verified) {
            throw new SiteTaken('Site ID is already used on-chain. Submit again with a new one.');
          }
        }
        const record = JSON.stringify([e.siteId, e.lat, e.lon, e.areaHectares, e.credits, e.sceneId, e.ndvi]);
        const hash = `0x${createHash('sha256').update(record).digest('hex')}`;
        return send(registry.verifyAndIssueCredits(e.siteId, e.credits, hash));
      }),
    projects: async () => {
      const ids: string[] = await registry.getAllSiteIds();
      return Promise.all(ids.map((id) => registry.getProject(id).then(toProject)));
    },
    retire: (amount, reason) =>
      serial(async () => {
        const wei = parseEther(String(amount));
        await send(token.approve(r.address, wei));
        return send(registry.retireCredits(wei, reason));
      }),
  };
}
