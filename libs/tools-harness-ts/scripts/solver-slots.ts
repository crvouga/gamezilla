// @io-wall-ok timers filesystem process environment
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

export const SOLVER_SLOTS_DIR_ENV = 'VERIFY_SOLVER_SLOTS_DIR';
export const SOLVER_SLOTS_ENV = 'VERIFY_SOLVER_SLOTS';
const POLL_MS = 250;
const MAX_POLLS = Number.MAX_SAFE_INTEGER;

function errorCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error))
    return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return errorCodeOf(error) === 'EPERM';
  }
}

function removeSlotClaim(path: string): void {
  try {
    unlinkSync(path);
  } catch (error) {
    if (errorCodeOf(error) === 'ENOENT') return;
    process.stderr.write(
      `could not release solver slot ${path}: ${String(error)}\n`
    );
  }
}

function readOwnerPid(path: string): number | undefined {
  try {
    return Number(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
}

function isLiveOwner(owner: number): boolean {
  return Number.isInteger(owner) && owner > 0 && alive(owner);
}

function tryClaim(path: string): boolean {
  try {
    const fd = openSync(path, 'wx');
    writeSync(fd, String(process.pid));
    closeSync(fd);
    return true;
  } catch (error) {
    if (errorCodeOf(error) !== 'EEXIST') throw error;
  }
  const owner = readOwnerPid(path);
  if (owner !== undefined && !isLiveOwner(owner)) removeSlotClaim(path);
  return false;
}

function claimFreeSlot(dir: string, slots: number): string | undefined {
  for (let index = 0; index < slots; index++) {
    const path = join(dir, `slot-${String(index)}`);
    if (tryClaim(path)) return path;
  }
  return undefined;
}

async function acquire(dir: string, slots: number): Promise<string> {
  mkdirSync(dir, { recursive: true });
  for (let poll = 0; poll < MAX_POLLS; poll++) {
    const path = claimFreeSlot(dir, slots);
    if (path !== undefined) return path;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`no solver slot became free in ${dir}`);
}

export function solverSlots(
  env: NodeJS.ProcessEnv = process.env,
  cpus: number = availableParallelism()
): number {
  const fromEnv = Number(env[SOLVER_SLOTS_ENV]);
  if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  return Math.min(4, Math.max(1, Math.floor(cpus / 3)));
}

export async function withSolverSlot<T>(
  work: () => Promise<T>,
  env: NodeJS.ProcessEnv = process.env
): Promise<T> {
  const dir =
    env[SOLVER_SLOTS_DIR_ENV]?.trim() ||
    join(env['TMPDIR'] ?? tmpdir(), 'verify-solver-slots');
  const path = await acquire(dir, solverSlots(env));
  const release = () => removeSlotClaim(path);
  process.once('exit', release);
  try {
    return await work();
  } finally {
    process.removeListener('exit', release);
    release();
  }
}
