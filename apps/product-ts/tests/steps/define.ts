import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { LiveWorld } from './live-world';

export const { Given, When, Then, Step } = stepsFor<LiveWorld>();

export const WARMUP_MS = 5 * 60 * 1000;

export async function eventually(
  probe: () => Promise<boolean>,
  opts: {
    readonly maxWaitMs: number;
    readonly retryMs: number;
    readonly now: () => number;
    readonly sleep: (ms: number) => Promise<void>;
  }
): Promise<boolean> {
  const deadline = opts.now() + opts.maxWaitMs;
  for (;;) {
    if (await probe()) return true;
    if (opts.now() >= deadline) return false;
    await opts.sleep(opts.retryMs);
  }
}
