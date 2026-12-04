// @io-wall-ok process platform

import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';

const API_DIR = join(import.meta.dirname, '..');
const API_PORT = 8788;
const INSPECTOR_PORT = 9231;
const MAX_ATTEMPTS = 3;
const RETRY_MS = 1_500;
const FAST_FAIL_MS = 8_000;
const BLOCKING_TIME_WAIT = 10_000;

const children: ChildProcess[] = [];

function createShutdownLatch() {
  let started = false;
  return {
    begin(): boolean {
      if (started) return false;
      started = true;
      return true;
    },
    isStarted(): boolean {
      return started;
    },
  };
}

const shutdownLatch = createShutdownLatch();

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function killGroup(pid: number, signal: NodeJS.Signals): void {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }
  process.kill(-pid, signal);
}

function killChild(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.exitCode !== null || child.killed) return;
  const pid = child.pid;
  if (pid === undefined) return;
  try {
    killGroup(pid, signal);
  } catch (groupError) {
    try {
      child.kill(signal);
    } catch (error) {
      process.stderr.write(
        `[serve-api] could not signal child ${String(pid)} (${messageOf(groupError)}; ${messageOf(error)})\n`
      );
    }
  }
}

function shutdown(exitCode: number): void {
  if (!shutdownLatch.begin()) return;
  for (const child of children) killChild(child, 'SIGTERM');
  wallTimers.setTimeout(() => {
    for (const child of children) killChild(child, 'SIGKILL');
    process.exit(exitCode);
  }, 2_000);
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(sig, () => {
    const codes: Record<string, number> = {
      SIGHUP: 129,
      SIGINT: 130,
      SIGTERM: 143,
    };
    shutdown(codes[sig] ?? 1);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => wallTimers.setTimeout(resolve, ms));
}

function countTcpTimeWait(): number {
  try {
    const result = spawnSync('netstat', ['-an', '-p', 'tcp'], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    });
    if (result.status !== 0 || typeof result.stdout !== 'string') return 0;
    let count = 0;
    for (const line of result.stdout.split('\n')) {
      if (line.includes('TIME_WAIT')) count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}

function assertEphemeralPortsAvailable(): void {
  const timeWait = countTcpTimeWait();
  if (timeWait < BLOCKING_TIME_WAIT) return;
  throw new Error(
    [
      `[serve-api] ephemeral ports exhausted (TIME_WAIT=${String(timeWait)}).`,
      'Stop other local stacks that open many TCP sockets (e.g. another monorepo',
      '`turbo dev` / Redis / Electron apps), wait ~30s for TIME_WAIT to drain,',
      'then retry `bun run --filter @apps/product-api-ts verify:api`.',
    ].join(' ')
  );
}

type WranglerRun = {
  readonly code: number;
  readonly elapsedMs: number;
};

function runWranglerOnce(): Promise<WranglerRun> {
  const startedAt = wallClock.now();
  return new Promise((resolve) => {
    const child = spawn(
      'wrangler',
      [
        'dev',
        '--port',
        String(API_PORT),
        '--inspector-port',
        String(INSPECTOR_PORT),
      ],
      {
        cwd: API_DIR,
        stdio: 'inherit',
        detached: true,
      }
    );
    children.push(child);
    child.on('exit', (code) => {
      const pid = child.pid;
      if (pid !== undefined) {
        try {
          killGroup(pid, 'SIGKILL');
        } catch (error) {
          process.stderr.write(
            `[serve-api] could not kill process group ${String(pid)}: ${messageOf(error)}\n`
          );
        }
      }
      resolve({ code: code ?? 1, elapsedMs: wallClock.now() - startedAt });
    });
  });
}

assertEphemeralPortsAvailable();

for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  if (shutdownLatch.isStarted()) process.exit(1);
  const { code, elapsedMs } = await runWranglerOnce();
  if (code === 0 || shutdownLatch.isStarted()) process.exit(code);
  const retryable = elapsedMs < FAST_FAIL_MS && attempt < MAX_ATTEMPTS;
  if (!retryable) process.exit(code);
  process.stderr.write(
    `[serve-api] wrangler exited in ${String(elapsedMs)}ms (code ${String(code)}); retry ${String(attempt)}/${String(MAX_ATTEMPTS)}…\n`
  );
  assertEphemeralPortsAvailable();
  await sleep(RETRY_MS);
}
