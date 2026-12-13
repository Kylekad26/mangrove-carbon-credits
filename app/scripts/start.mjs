// One-command start: secrets, local chain, contracts, website, server.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url));
const chainDir = fileURLToPath(new URL('../../blockchain', import.meta.url));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const shell = process.platform === 'win32';
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell });

// Add random passwords to blockchain/.env without replacing existing values.
const envPath = `${chainDir}/.env`;
let env = readFileSync(existsSync(envPath) ? envPath : `${chainDir}/.env.example`, 'utf8');
for (const name of ['COMPANY_PASSWORD', 'ADMIN_PASSWORD']) {
  const found = env.match(new RegExp(`^${name}=(.*)$`, 'm'));
  const line = `${name}=${randomBytes(9).toString('base64url')}`;
  if (!found) env = `${env.trimEnd()}\n${line}\n`;
  else if (!found[1].trim()) env = env.replace(found[0], line);
}
writeFileSync(envPath, env, { mode: 0o600 });

run(npm, ['install'], chainDir);
run(npm, ['install'], app);

const portOpen = (port) => new Promise((resolve) => {
  const socket = connect(port, '127.0.0.1', () => { socket.end(); resolve(true); });
  socket.on('error', () => resolve(false));
});

let node;
const stop = () => {
  if (!node) return;
  if (shell) spawn('taskkill', ['/T', '/F', '/PID', String(node.pid)]);
  else try { process.kill(-node.pid); } catch {}
  node = undefined;
};
process.on('exit', stop);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));

if (!(await portOpen(8545))) {
  node = spawn(npx, ['hardhat', 'node'], { cwd: chainDir, stdio: 'ignore', detached: !shell, shell });
  for (let i = 0; !(await portOpen(8545)); i++) {
    if (i > 120) throw new Error('The local chain did not start.');
    await new Promise((r) => setTimeout(r, 500));
  }
}
run(npx, ['hardhat', 'run', 'scripts/deploy.js', '--network', 'localhost'], chainDir);
run(npm, ['run', 'build'], app);

const server = spawn(npm, ['run', 'server'], { cwd: app, stdio: 'inherit', shell });
server.on('exit', (code) => process.exit(code ?? 0));
console.log('\nSign in as "company" or "admin". Passwords are in blockchain/.env\n');
