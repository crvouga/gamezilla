// @io-wall-ok network filesystem process environment

import { existsSync, readFileSync } from 'node:fs';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';

const DEFAULT_ORIGIN = 'http://localhost:8788';
const POLL_MS = 250;
const timeoutMs = Number(process.env['API_HEALTH_WAIT_MS'] ?? '120000');
const apiPidRaw = (process.env['API_PID'] ?? '').trim();
const apiPid = apiPidRaw.length > 0 ? Number(apiPidRaw) : NaN;
const apiLog = (process.env['API_LOG'] ?? '').trim();

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readApiLogTail(): string {
  if (apiLog.length === 0 || !existsSync(apiLog)) return '';
  try {
    const text = readFileSync(apiLog, { encoding: 'utf8' });
    const lines = text.split('\n');
    return lines.slice(-200).join('\n').trimEnd();
  } catch {
    return '';
  }
}

function formatApiLog(): string {
  const tail = readApiLogTail();
  return tail.length > 0
    ? `\nProcess output:\n${tail}`
    : apiLog.length > 0
      ? `\n(API log empty or unreadable: ${apiLog})`
      : '';
}

type HealthProbe =
  | { readonly ready: true }
  | { readonly ready: false; readonly reason: string };

async function probeHealth(healthUrl: string): Promise<HealthProbe> {
  try {
    const res = await globalThis.fetch(healthUrl);
    if (res.ok) return { ready: true };
    return { ready: false, reason: `HTTP ${String(res.status)}` };
  } catch (e) {
    return { ready: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

function assertApiStillRunning(): void {
  if (Number.isFinite(apiPid) && apiPid > 0 && !isPidAlive(apiPid)) {
    throw new Error(
      `API /api/health: API process (pid ${String(apiPid)}) exited before becoming healthy.${formatApiLog()}`
    );
  }
}

async function waitUntilHealthy(healthUrl: string): Promise<void> {
  const deadline = wallClock.now() + timeoutMs;
  const maxProbes = Math.ceil(timeoutMs / POLL_MS);
  let lastReason = 'unknown';
  for (
    let probe = 0;
    probe < maxProbes && wallClock.now() < deadline;
    probe++
  ) {
    assertApiStillRunning();
    const result = await probeHealth(healthUrl);
    if (result.ready) return;
    lastReason = result.reason;
    await new Promise<void>((resolve) => {
      wallTimers.setTimeout(() => resolve(), POLL_MS);
    });
  }
  throw new Error(
    `API /api/health: timed out (${String(timeoutMs)}ms). Last: ${lastReason}${formatApiLog()}`
  );
}

const fromEnv = process.env['LOCAL_PREVIEW_API_ORIGIN']?.trim();
const origin =
  fromEnv !== undefined && fromEnv.length > 0 ? fromEnv : DEFAULT_ORIGIN;
const healthUrl = `${origin}/api/health`;

await waitUntilHealthy(healthUrl);
process.stdout.write(`[wait-for-api-health] ready ${healthUrl}\n`);
process.exit(0);
