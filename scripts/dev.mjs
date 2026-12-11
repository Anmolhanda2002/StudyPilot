#!/usr/bin/env node
/**
 * One command for local development:
 *
 *   npm run dev            API + student web app + admin dashboard
 *   npm run dev -- --mobile   ...and the Expo mobile app too
 *
 * On first run it creates the env files (with random JWT secrets and a local super admin).
 * MongoDB is optional: if none is running, the API starts a built-in development database.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const withMobile = process.argv.includes('--mobile');
const isWin = process.platform === 'win32';

const DEV_ADMIN_EMAIL = 'admin@example.com';
const DEV_ADMIN_PASSWORD = 'Admin12345';

// ------------------------------------------------------------------ env files
function ensureApiEnv() {
  const file = path.join(root, 'apps/api/.env');
  const created = !existsSync(file);
  if (created) copyFileSync(path.join(root, 'apps/api/.env.example'), file);
  const secret = () => randomBytes(48).toString('base64url');
  const defaults = {
    JWT_ACCESS_SECRET: secret(),
    JWT_REFRESH_SECRET: secret(),
    SEED_SUPER_ADMIN_EMAIL: DEV_ADMIN_EMAIL,
    SEED_SUPER_ADMIN_PASSWORD: DEV_ADMIN_PASSWORD,
  };
  let text = readFileSync(file, 'utf8');
  let changed = false;
  for (const [key, value] of Object.entries(defaults)) {
    const re = new RegExp(`^${key}=\\s*$`, 'm'); // only fill keys that are present but empty
    if (re.test(text)) {
      text = text.replace(re, `${key}=${value}`);
      changed = true;
    } else if (!new RegExp(`^${key}=`, 'm').test(text)) {
      text += `\n${key}=${value}\n`;
      changed = true;
    }
  }
  if (changed) writeFileSync(file, text);
  if (created) console.log('Created apps/api/.env (random JWT secrets, local super admin).');
  const read = (k) => new RegExp(`^${k}=(.*)$`, 'm').exec(text)?.[1]?.trim();
  return {
    email: read('SEED_SUPER_ADMIN_EMAIL'),
    password: read('SEED_SUPER_ADMIN_PASSWORD'),
    port: read('PORT') || '4000',
  };
}

function ensureClientEnv(app) {
  const target = path.join(root, `apps/${app}/.env.local`);
  const example = path.join(root, `apps/${app}/.env.example`);
  if (!existsSync(target) && existsSync(example)) {
    copyFileSync(example, target);
    console.log(`Created apps/${app}/.env.local.`);
  }
}

if (!existsSync(path.join(root, 'node_modules'))) {
  console.log('Installing dependencies (first run)...');
  const r = spawnSync('npm', ['install'], { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const admin = ensureApiEnv();
ensureClientEnv('web');
ensureClientEnv('admin');

// ------------------------------------------------------------------ already running?
// Next.js allows one dev server per app and records it in .next/dev/lock. If this project is
// already running (e.g. `npm run dev` in another terminal), say so instead of failing.
function runningNext(app) {
  try {
    const lock = JSON.parse(readFileSync(path.join(root, `apps/${app}/.next/dev/lock`), 'utf8'));
    process.kill(lock.pid, 0); // throws if the process is gone
    return lock;
  } catch {
    return null;
  }
}
const running = { web: runningNext('web'), admin: runningNext('admin') };
if (running.web || running.admin) {
  const lines = Object.entries(running)
    .filter(([, lock]) => lock)
    .map(([app, lock]) => `  ${app.padEnd(6)} ${lock.appUrl}   (PID ${lock.pid})`);
  console.log(
    [
      '',
      '\x1b[1mThis project is already running in another terminal:\x1b[0m',
      ...lines,
      '',
      `Open those URLs, or stop it first (Ctrl+C in that terminal${isWin ? ', or: taskkill /PID <pid> /T /F' : ''})`,
      'and run `npm run dev` again.',
      '',
    ].join('\n'),
  );
  process.exit(running.web && running.admin ? 0 : 1);
}

// ------------------------------------------------------------------ ports
// If a default port is taken (e.g. by another project), use the next free one and tell every
// app about it, so nothing has to be edited by hand.
function isFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, () => srv.close(() => resolve(true)));
  });
}
const taken = new Set();
async function pickPort(preferred) {
  for (let port = preferred; port < preferred + 100; port++) {
    if (!taken.has(port) && (await isFree(port))) {
      taken.add(port);
      if (port !== preferred) console.log(`Port ${preferred} is busy; using ${port} instead.`);
      return port;
    }
  }
  throw new Error(`No free port near ${preferred}`);
}
const apiPort = await pickPort(Number(admin.port));
const webPort = await pickPort(3000);
const adminPort = await pickPort(3001);
const apiUrl = `http://localhost:${apiPort}`;
const webUrl = `http://localhost:${webPort}`;
const adminUrl = `http://localhost:${adminPort}`;

// ------------------------------------------------------------------ processes
const colors = { api: 36, web: 32, admin: 35, mobile: 33 };
const clientEnv = { NEXT_PUBLIC_API_URL: apiUrl };
const services = [
  {
    name: 'api',
    cwd: 'apps/api',
    command: 'npm run dev',
    // Real environment variables take precedence over apps/api/.env.
    env: { PORT: String(apiPort), CORS_ORIGINS: `${webUrl},${adminUrl}`, APP_WEB_URL: webUrl },
  },
  { name: 'web', cwd: 'apps/web', command: `npx next dev -p ${webPort}`, env: clientEnv },
  { name: 'admin', cwd: 'apps/admin', command: `npx next dev -p ${adminPort}`, env: clientEnv },
  ...(withMobile
    ? [{ name: 'mobile', cwd: 'apps/mobile', command: 'npx expo start', env: {} }]
    : []),
];
const width = Math.max(...services.map((s) => s.name.length));
const children = [];
let stopping = false;

function pipe(stream, label, out) {
  let buf = '';
  stream.on('data', (chunk) => {
    buf += chunk.toString();
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? '';
    for (const line of lines) out.write(`${label} ${line}\n`);
  });
}

for (const svc of services) {
  const label = `\x1b[${colors[svc.name]}m[${svc.name.padEnd(width)}]\x1b[0m`;
  const child = spawn(svc.command, {
    cwd: path.join(root, svc.cwd),
    shell: true,
    env: { ...process.env, FORCE_COLOR: '1', ...svc.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  pipe(child.stdout, label, process.stdout);
  pipe(child.stderr, label, process.stderr);
  child.on('exit', (code) => {
    if (stopping) return;
    console.error(`${label} exited with code ${code}. Stopping everything.`);
    stopAll(code ?? 1);
  });
  children.push(child);
}

function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    if (isWin) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

// ------------------------------------------------------------------ ready banner
async function waitFor(url, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end && !stopping) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

const [apiUp, webUp, adminUp] = await Promise.all([
  waitFor(`${apiUrl}/health/ready`, 180_000),
  waitFor(webUrl, 180_000),
  waitFor(adminUrl, 180_000),
]);
if (!stopping) {
  const mark = (ok) =>
    ok ? '\x1b[32mrunning\x1b[0m' : '\x1b[31mnot responding (see logs above)\x1b[0m';
  console.log(`
\x1b[1m================ All services ================\x1b[0m
  API             ${apiUrl}   ${mark(apiUp)}
  API docs        ${apiUrl}/api/docs
  Student app     ${webUrl}   ${mark(webUp)}
  Admin dashboard ${adminUrl}   ${mark(adminUp)}
  Admin login     ${admin.email ?? '(set SEED_SUPER_ADMIN_EMAIL in apps/api/.env)'} / ${admin.password ?? ''}
  Press Ctrl+C to stop everything.
\x1b[1m==============================================\x1b[0m
`);
}
