import { assert } from '@pkgs/assert-root-shared-ts/singleton';

const CHECKPOINT_SEQ_SPACE = 1_000_000;

export function formatCheckpoint(nowMs: number, seq: number): string {
  assert.nonNegativeInteger(
    nowMs,
    'checkpoint time must be a non-negative integer'
  );
  assert.nonNegativeInteger(
    seq,
    'checkpoint sequence must be a non-negative integer'
  );
  assert.ok(
    seq < CHECKPOINT_SEQ_SPACE,
    'checkpoint sequence must fit in six digits'
  );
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
      const candidate =
        seq < CHECKPOINT_SEQ_SPACE
          ? BigInt(formatCheckpoint(now(), seq))
          : last;
      last = candidate > last ? candidate : last + 1n;
      return last.toString();
    },
    highWater: () => last,
  };
}
