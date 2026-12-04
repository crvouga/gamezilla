import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Action } from './effect';
import { memoRead, popMemoFrame, pushMemoFrame } from './memo';
import type { Rng } from './rng';

export class ActionNotEnabled extends Error {
  readonly action: string;
  constructor(action: string) {
    super(`ActionNotEnabled: '${action}'`);
    this.name = 'ActionNotEnabled';
    this.action = action;
  }
}

export type ProbeResult =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly weight: number;
      readonly args: readonly unknown[];
    };

type ProbeOptions = {
  readonly drawArgs?: boolean;
  readonly rng?: Rng;
};

async function sampleArgs<S>(
  action: Action<S, unknown[]>,
  surface: S,
  opts: ProbeOptions | undefined
): Promise<readonly unknown[]> {
  if (opts?.drawArgs !== true || action.sample === undefined) return [];
  const rng = opts.rng;
  if (rng === undefined) {
    throw new Error('probe: drawArgs requires rng');
  }
  const gen = await action.sample(surface);
  const sampled: unknown = gen(rng);
  return Array.isArray(sampled) ? sampled : [sampled];
}

export async function probe<S>(
  action: Action<S, unknown[]>,
  surface: S,
  opts?: ProbeOptions
): Promise<ProbeResult> {
  const enabled = await action.enabled(surface);
  if (!enabled) return { enabled: false };
  const weight = await action.weight(surface);
  if (!(weight > 0)) return { enabled: false };

  const args = await sampleArgs(action, surface, opts);
  return { enabled: true, weight, args };
}

export async function probeAll<S>(
  actions: readonly Action<S, unknown[]>[],
  surface: S,
  drawArgs: boolean,
  rng: Rng
): Promise<
  readonly {
    readonly action: Action<S, unknown[]>;
    readonly result: ProbeResult;
  }[]
> {
  pushMemoFrame();
  try {
    const out: {
      readonly action: Action<S, unknown[]>;
      readonly result: ProbeResult;
    }[] = [];
    for (let i = 0; i < actions.length; i++) {
      const action = present(actions[i], 'actions[i]');
      const result = await probe(action, surface, {
        drawArgs,
        rng: rng.fork(`probe:${action.name}:${i}`),
      });
      out.push({ action, result });
    }
    return out;
  } finally {
    popMemoFrame();
  }
}

export async function readThroughMemo<S, A extends unknown[], T>(
  fn: (s: S, ...args: A) => T | Promise<T>,
  surface: S,
  ...args: A
): Promise<T> {
  return memoRead(fn, surface, args);
}
