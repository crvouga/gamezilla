export type ResourceRead = (path: string, maxBytes: number) => string | null;
export const RESOURCE_READ_BYTES = 4096;
export const RESOURCE_MOUNT_BYTES = 16384;

function read(
  readFile: ResourceRead,
  path: string,
  max = RESOURCE_READ_BYTES
): string {
  try {
    return (readFile(path, max) ?? '').slice(0, max);
  } catch {
    return '';
  }
}

function number(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

function field(source: string, key: string): number | null {
  return number(
    source
      .split('\n')
      .find((line) => line.startsWith(`${key} `))
      ?.trim()
      .split(/\s+/)[1]
  );
}

function bytes(source: string, key: string): number | null {
  const value = number(
    source
      .split('\n')
      .find((line) => line.startsWith(`${key}:`))
      ?.trim()
      .split(/\s+/)[1]
  );
  return value !== null && Number.isSafeInteger(value * 1024)
    ? value * 1024
    : null;
}

function safePath(value: string): boolean {
  return (
    value.startsWith('/') &&
    value.length <= 2048 &&
    !value.split('/').includes('..') &&
    !/[\x00-\x1f]/.test(value)
  );
}

function ownCgroupPath(readFile: ResourceRead): string | null {
  const group = read(readFile, '/proc/self/cgroup')
    .split('\n')
    .find((line) => line.startsWith('0::'))
    ?.slice(3);
  return group === undefined || !safePath(group) ? null : group;
}

function unescapeMountField(raw: string | undefined): string | undefined {
  return raw?.replace(/\\([0-7]{3})/g, (_, code: string) =>
    String.fromCharCode(Number.parseInt(code, 8))
  );
}

type CgroupMount = { readonly root: string; readonly mount: string };

function cgroupMountFields(parts: readonly string[]): CgroupMount | null {
  const root = unescapeMountField(parts[3]);
  const mount = unescapeMountField(parts[4]);
  if (root === undefined || mount === undefined) return null;
  if (!safePath(root) || !safePath(mount)) return null;
  return { root, mount };
}

function isWithinCgroupRoot(group: string, root: string): boolean {
  return root === '/' || group === root || group.startsWith(`${root}/`);
}

function cgroupMountDirectory(line: string, group: string): string | null {
  const [before, after] = line.split(' - ');
  if (!after?.startsWith('cgroup2 ')) return null;
  const fields = cgroupMountFields((before ?? '').split(' '));
  if (fields === null || !isWithinCgroupRoot(group, fields.root)) return null;
  const relative = group
    .slice(fields.root === '/' ? 1 : fields.root.length)
    .replace(/^\//, '');
  return `${fields.mount.replace(/\/$/, '')}/${relative}`.replace(/\/$/, '');
}

function cgroupDirectory(readFile: ResourceRead): string | null {
  const group = ownCgroupPath(readFile);
  if (group === null) return null;
  const mounts = read(readFile, '/proc/self/mountinfo', RESOURCE_MOUNT_BYTES);
  for (const line of mounts.split('\n')) {
    const directory = cgroupMountDirectory(line, group);
    if (directory !== null) return directory;
  }
  return null;
}

function isCpuRow(row: readonly string[], ticks: readonly (number | null)[]) {
  return (
    row[0] === 'cpu' && ticks.length === 8 && ticks.every((n) => n !== null)
  );
}

function totalCpuTicks(
  ticks: readonly (number | null)[],
  valid: boolean
): number | null {
  if (!valid) return null;
  const total = ticks.reduce<number>((sum, n) => sum + (n ?? 0), 0);
  return Number.isSafeInteger(total) ? total : null;
}

function cpu(source: string) {
  const row = source.split('\n')[0]?.trim().split(/\s+/) ?? [];
  const ticks = row.slice(1, 9).map(number);
  const valid = isCpuRow(row, ticks);
  return {
    cpuTicks: totalCpuTicks(ticks, valid),
    cpuIdleTicks: valid ? (ticks[3] ?? null) : null,
    cpuStealTicks: valid ? (ticks[7] ?? null) : null,
  };
}

function pressure(source: string, kind: 'some' | 'full'): number | null {
  const row = source.split('\n').find((line) => line.startsWith(`${kind} `));
  return number(
    row
      ?.split(/\s+/)
      .find((part) => part.startsWith('total='))
      ?.slice(6)
  );
}

export function sampleRunnerResources(readFile: ResourceRead, atMs: number) {
  const group = cgroupDirectory(readFile);
  const cgroup = (file: string) =>
    group === null ? '' : read(readFile, `${group}/${file}`);
  const quota = cgroup('cpu.max').trim().split(/\s+/);
  const stats = cgroup('cpu.stat');
  const events = cgroup('memory.events');
  const memory = read(readFile, '/proc/meminfo');
  const memoryPressure = read(readFile, '/proc/pressure/memory');
  return {
    atMs: Number.isFinite(atMs) && atMs >= 0 ? atMs : null,
    gauges: {
      cgroupVersion: group === null ? null : 2,
      cpuQuotaUs: number(quota[0]),
      cpuPeriodUs: number(quota[1]),
      memoryTotalBytes: bytes(memory, 'MemTotal'),
      memoryAvailableBytes: bytes(memory, 'MemAvailable'),
      cgroupMemoryBytes: number(cgroup('memory.current').trim()),
      cgroupMemoryLimitBytes: number(cgroup('memory.max').trim()),
      memoryHighEvents: field(events, 'high'),
      memoryMaxEvents: field(events, 'max'),
      memoryOomEvents: field(events, 'oom'),
      memoryOomKills: field(events, 'oom_kill'),
    },
    counters: {
      ...cpu(read(readFile, '/proc/stat')),
      cpuUsageUs: field(stats, 'usage_usec'),
      cpuThrottledUs: field(stats, 'throttled_usec'),
      cpuPeriods: field(stats, 'nr_periods'),
      cpuThrottledPeriods: field(stats, 'nr_throttled'),
      hostCpuPressureSomeUs: pressure(
        read(readFile, '/proc/pressure/cpu'),
        'some'
      ),
      hostMemoryPressureSomeUs: pressure(memoryPressure, 'some'),
      hostMemoryPressureFullUs: pressure(memoryPressure, 'full'),
      hostIoPressureFullUs: pressure(
        read(readFile, '/proc/pressure/io'),
        'full'
      ),
    },
  };
}

export type RunnerResourceSample = ReturnType<typeof sampleRunnerResources>;
