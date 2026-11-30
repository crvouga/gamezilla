import type { Read } from '@pkgs/harness-root-shared-ts/effect';
import type { JsonValue } from '@pkgs/harness-root-shared-ts/json';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import type { SyncHarness } from './scenario-system';

const EXAMPLE_STEP_MS = 25;

export type UntilExampleOpts = {
  readonly stepMs?: number;
  readonly maxMs?: number;
  readonly pred?: (value: JsonValue) => boolean;
};

export type NeverExampleOpts = {
  readonly forMs: number;
  readonly stepMs?: number;
  readonly pred?: (value: JsonValue) => boolean;
};

export async function untilExample<T extends JsonValue>(
  s: Run<SyncHarness>,
  read: Read<SyncHarness, [], T>,
  opts?: UntilExampleOpts
): Promise<T> {
  return s.until(read, {
    stepMs: opts?.stepMs ?? EXAMPLE_STEP_MS,
    ...(opts?.maxMs !== undefined ? { maxMs: opts.maxMs } : {}),
    ...(opts?.pred !== undefined
      ? { pred: opts.pred as (t: T) => boolean }
      : {}),
  });
}

export async function neverExample<T extends JsonValue>(
  s: Run<SyncHarness>,
  read: Read<SyncHarness, [], T>,
  opts: NeverExampleOpts
): Promise<void> {
  return s.never(read, {
    forMs: opts.forMs,
    stepMs: opts.stepMs ?? EXAMPLE_STEP_MS,
    ...(opts.pred !== undefined
      ? { pred: opts.pred as (t: T) => boolean }
      : {}),
  });
}
