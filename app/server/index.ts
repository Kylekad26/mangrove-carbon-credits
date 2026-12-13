import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './app.ts';
import { connectChain, type Chain } from './chain.ts';
import { sentinel2 } from './satellite.ts';

const envFile = fileURLToPath(new URL('../../blockchain/.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env;

const network = (env.NETWORK ?? 'local').toLowerCase();
const rpc = network === 'local' ? env.RPC_URL || 'http://127.0.0.1:8545'
  : env[`${network.toUpperCase()}_RPC_URL`]!;
// Hardhat's published test key: worthless outside a local chain.
const key = env.PRIVATE_KEY
  || (network === 'local' ? '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' : '');

let chain: Chain | null = null;
try {
  chain = connectChain(rpc, key, network);
} catch (error) {
  console.warn(`Blockchain disabled: ${(error as Error).message}`);
}

const app = createApp({
  satellite: sentinel2,
  chain,
  passwords: { company: env.COMPANY_PASSWORD, admin: env.ADMIN_PASSWORD },
});

const dist = fileURLToPath(new URL('../dist', import.meta.url));
app.use(express.static(dist));
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  res.sendFile('index.html', { root: dist });
});

const port = Number(env.PORT ?? 8000);
app.listen(port, '127.0.0.1', () => console.log(`BlueChain MRV running at http://127.0.0.1:${port}`));
