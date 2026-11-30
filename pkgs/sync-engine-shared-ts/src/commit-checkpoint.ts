export function formatCheckpoint(nowMs: number, seq: number): string {
  return `${nowMs}${String(seq).padStart(6, '0')}`;
}

export type MonotonicCheckpointOpts = {
  readonly initialLast?: bigint;
};

export type MonotonicCheckpoint = {
  readonly next: () => string;
  readonly highWater: () => bigint;
};

export function createMonotonicCheckpoint(
  now: () => number,
  opts?: MonotonicCheckpointOpts
): MonotonicCheckpoint {
  let seq = 0;
  let last = opts?.initialLast ?? 0n;
  return {
    next: () => {
      seq += 1;
      const candidate = BigInt(formatCheckpoint(now(), seq));
      last = candidate > last ? candidate : last + 1n;
      return last.toString();
    },
    highWater: () => last,
  };
}
