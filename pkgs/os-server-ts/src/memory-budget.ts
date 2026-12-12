// @io-wall-ok filesystem process
import { readFileSync } from 'node:fs';
import { totalmem } from 'node:os';

const CGROUP_ROOT = '/sys/fs/cgroup';

export type MemoryProbe = {
  readonly constrained: () => number;
  readonly total: () => number;
  readonly readFile: (path: string) => string | undefined;
};

function readText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

export const HOST_PROBE: MemoryProbe = {
  constrained: () => process.constrainedMemory(),
  total: totalmem,
  readFile: readText,
};

function limitBytes(text: string | undefined): number | undefined {
  const value = text?.trim();
  if (value === undefined || value === '' || value === 'max') return undefined;
  const bytes = Number(value);
  return Number.isSafeInteger(bytes) && bytes > 0 ? bytes : undefined;
}

function cgroupDirs(selfCgroup: string): readonly string[] {
  const line = selfCgroup.split('\n').find((entry) => entry.startsWith('0::'));
  const path = line?.slice(3).trim();
  if (path === undefined || !path.startsWith('/')) return [];
  const parts = path.split('/').filter((part) => part !== '');
  return parts.map((_, index) => `/${parts.slice(0, index + 1).join('/')}`);
}

export function cgroupMemoryLimit(
  readFile: MemoryProbe['readFile']
): number | undefined {
  const limits = cgroupDirs(readFile('/proc/self/cgroup') ?? '').flatMap(
    (dir) =>
      ['memory.high', 'memory.max'].flatMap((file) => {
        const bytes = limitBytes(readFile(`${CGROUP_ROOT}${dir}/${file}`));
        return bytes === undefined ? [] : [bytes];
      })
  );
  return limits.length === 0 ? undefined : Math.min(...limits);
}

export function memoryBudget(probe: MemoryProbe = HOST_PROBE): number {
  const constrained = probe.constrained();
  const candidates = [
    probe.total(),
    ...(Number.isSafeInteger(constrained) && constrained > 0
      ? [constrained]
      : []),
    ...[cgroupMemoryLimit(probe.readFile)].filter(
      (bytes): bytes is number => bytes !== undefined
    ),
  ];
  return Math.min(...candidates);
}
