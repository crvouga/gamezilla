import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';

export type Rng = {
  readonly next: () => number;
  readonly fork: (name: string) => Rng;
};

export function createRng(seed: number | bigint | string): Rng {
  return wrapSeeded(createSeededRng(seed));
}

export function wrapSeeded(seeded: SeededRng): Rng {
  return {
    next: () => seeded.random(),
    fork(name) {
      return wrapSeeded(seeded.fork(name));
    },
  };
}

export function asSeededRng(
  rng: Rng & { readonly _seeded?: SeededRng }
): SeededRng {
  if (rng._seeded !== undefined) return rng._seeded;
  throw new Error(
    'Rng: no SeededRng backing; use createRng / recording wrappers'
  );
}

type RngInternal = Rng & { readonly _seeded: SeededRng };

export function createRngInternal(seed: number | bigint | string): RngInternal {
  const seeded = createSeededRng(seed);
  const wrap = (s: SeededRng): RngInternal => ({
    _seeded: s,
    next: () => s.random(),
    fork(name) {
      return wrap(s.fork(name));
    },
  });
  return wrap(seeded);
}

export type RecordingRng = Rng & {
  readonly draws: () => readonly number[];
  readonly clear: () => void;
};

export function createRecordingRng(base: Rng): RecordingRng {
  const buf: number[] = [];
  const wrap = (r: Rng): RecordingRng => ({
    next() {
      const v = r.next();
      buf.push(v);
      return v;
    },
    fork(name) {
      return wrap(r.fork(name));
    },
    draws: () => buf.slice(),
    clear() {
      buf.length = 0;
    },
  });
  return wrap(base);
}

export type ReplayingRng = Rng & {
  readonly remaining: () => number;
};

export function createReplayingRng(draws: readonly number[]): ReplayingRng {
  let i = 0;
  const next = (): number => {
    if (i >= draws.length) {
      throw new Error(
        `ReplayingRng: exhausted after ${String(draws.length)} draws`
      );
    }
    return present(draws[i++], 'draws[i++]');
  };
  const self: ReplayingRng = {
    next,
    fork() {
      return self;
    },
    remaining: () => draws.length - i,
  };
  return self;
}
