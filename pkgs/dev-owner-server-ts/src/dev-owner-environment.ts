// @io-wall-ok filesystem process platform
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';

export type OwnerStamp = {
  root: string;
  boot: string | null;
  cwd: string | null;
};
function macProbe(): string {
  const source = join(import.meta.dirname, 'dev-owner-probe.c');
  const dir = join(import.meta.dirname, '../../../.cache/dev-owner');
  const binary = join(dir, 'probe-darwin');
  mkdirSync(dir, { recursive: true });
  if (
    !existsSync(binary) ||
    statSync(binary).mtimeMs < statSync(source).mtimeMs
  ) {
    const temporary = `${binary}.${process.pid}`;
    execFileSync('cc', ['-O2', '-Wall', '-Werror', source, '-o', temporary], {
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: 30000,
    });
    renameSync(temporary, binary);
  }
  return binary;
}

function probeMacOwners(pids: number[]): string {
  try {
    return execFileSync(macProbe(), pids.map(String), {
      encoding: 'utf8',
      timeout: 15000,
      maxBuffer: 8 * 1024 * 1024,
    });
  } catch {
    throw new Error('Ownership stamp probe failed; refusing cleanup');
  }
}

function macStamps(pids: number[]): Map<number, OwnerStamp> {
  const stamps = new Map<number, OwnerStamp>();
  for (const line of probeMacOwners(pids).trim().split('\n')) {
    const [pid, root, boot, cwd] = line.split('\t');
    if (root)
      stamps.set(Number(pid), { root, boot: boot || null, cwd: cwd || null });
  }
  return stamps;
}

function procStamp(pid: number): OwnerStamp | undefined {
  try {
    const env = readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0');
    const root = env
      .find((entry) => entry.startsWith('DEV_OWNER_ROOT='))
      ?.slice(15);
    const boot = env
      .find((entry) => entry.startsWith('DEV_OWNER_BOOT='))
      ?.slice(15);
    if (!root) return undefined;
    return {
      root,
      boot: boot ?? null,
      cwd: readlinkSync(`/proc/${pid}/cwd`),
    };
  } catch {
    return undefined;
  }
}

function procStamps(pids: number[]): Map<number, OwnerStamp> {
  const stamps = new Map<number, OwnerStamp>();
  for (const pid of pids) {
    const stamp = procStamp(pid);
    if (stamp) stamps.set(pid, stamp);
  }
  return stamps;
}

export function ownerEnvironments(pids: number[]): Map<number, OwnerStamp> {
  if (!pids.length) return new Map();
  return process.platform === 'darwin' ? macStamps(pids) : procStamps(pids);
}
