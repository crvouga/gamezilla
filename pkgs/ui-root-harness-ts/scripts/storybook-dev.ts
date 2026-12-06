// @io-wall-ok clock timers network filesystem process environment
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { storybookNetwork } from '../storybook/network';

type Manifest = {
  pid: number;
  status: string;
  localUrl: string;
  startedAtMs?: number;
  readyAtMs?: number;
  durationMs?: number;
};

const READY_POLL_LIMIT = 1_000_000;
const WEB_WAIT_LIMIT = 150;

const pkg = join(import.meta.dirname, '..');
const REPO_ROOT = join(pkg, '../..');
const network = storybookNetwork(process.env);
const localUrl = `http://${network.host}:${network.port}`;
const manifestPath = join(pkg, '.cache/storybook-dev.json');
mkdirSync(dirname(manifestPath), { recursive: true });

function isManifest(value: unknown): value is Manifest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'pid' in value &&
    typeof value.pid === 'number' &&
    'status' in value &&
    typeof value.status === 'string' &&
    'localUrl' in value &&
    typeof value.localUrl === 'string'
  );
}

function readManifest(path: string): Manifest | undefined {
  if (!existsSync(path)) return undefined;
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  return isManifest(parsed) ? parsed : undefined;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function assertNoActiveStorybook(path: string): void {
  const previous = readManifest(path);
  if (previous === undefined) return;
  if (previous.status === 'stopped' || !isProcessAlive(previous.pid)) return;
  throw new Error(
    `Storybook is already starting or running at ${previous.localUrl}. Stop local services or use another worktree.`
  );
}

function record(
  status: 'starting' | 'ready' | 'stopped',
  timing?: {
    readonly startedAtMs?: number;
    readonly readyAtMs?: number;
    readonly durationMs?: number;
  }
) {
  writeFileSync(
    manifestPath,
    `${JSON.stringify({ status, pid: process.pid, host: network.host, port: network.port, localUrl, ...timing }, null, 2)}\n`
  );
}

function shouldWaitForProductWeb(): boolean {
  const raw = process.env['LOCALHOST_STACK_ARGS'];
  if (!raw) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && !parsed.includes('--no-web');
  } catch {
    return !raw.includes('--no-web');
  }
}

async function waitForProductWeb(): Promise<void> {
  if (!shouldWaitForProductWeb()) return;
  const webServicePath = join(
    REPO_ROOT,
    '.cache/localhost-stack/dev/services/web.json'
  );
  for (let attempt = 0; attempt < WEB_WAIT_LIMIT; attempt++) {
    if (existsSync(webServicePath)) return;
    await Bun.sleep(100);
  }
}

async function isStorybookReady(): Promise<boolean> {
  try {
    const response = await fetch(`${localUrl}/index.json`, {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function pollUntilReady(
  hasExited: () => boolean,
  startedAtMs: number
): Promise<void> {
  for (let attempt = 0; attempt < READY_POLL_LIMIT && !hasExited(); attempt++) {
    if (await isStorybookReady()) {
      const readyAtMs = Date.now();
      record('ready', {
        startedAtMs,
        readyAtMs,
        durationMs: readyAtMs - startedAtMs,
      });
      return;
    }
    await Bun.sleep(100);
  }
}

async function main(): Promise<number> {
  assertNoActiveStorybook(manifestPath);
  record('starting');
  await waitForProductWeb();
  const startedAtMs = Date.now();
  process.stdout.write(`[storybook] Local: ${localUrl}\n`);
  const require = createRequire(import.meta.url);
  const cli = join(
    dirname(require.resolve('storybook/package.json')),
    'dist/bin/dispatcher.js'
  );
  const child = spawn(
    'node',
    [
      cli,
      'dev',
      '--ci',
      '--no-open',
      '--exact-port',
      '-c',
      'storybook',
      '--host',
      network.host,
      '-p',
      String(network.port),
      ...process.argv.slice(2),
    ],
    { cwd: pkg, stdio: 'inherit' }
  );
  const stop = () => child.kill('SIGTERM');
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(signal, stop);
  let exited = false;
  void pollUntilReady(() => exited, startedAtMs);
  const code = await new Promise<number>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (status) => resolve(status ?? 1));
  });
  exited = true;
  record('stopped');
  return code;
}

process.exit(await main());
