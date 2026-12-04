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
  const maxProbes =
    opts.retryMs > 0
      ? Math.ceil(opts.maxWaitMs / opts.retryMs) + 1
      : Number.MAX_SAFE_INTEGER;
  for (let attempt = 0; attempt < maxProbes; attempt++) {
    if (await probe()) return true;
    if (opts.now() >= deadline) return false;
    await opts.sleep(opts.retryMs);
  }
  return false;
}
