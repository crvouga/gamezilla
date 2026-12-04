import { isHostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { TraceContext } from '@pkgs/quint-shared-ts/registry';
import { setQuintWorld } from '@pkgs/quint-shared-ts/registry';

import type { OpenHarness } from './open-harness';
import type { OpenPackageHarness } from './spec-world';
import { recordingRun } from './spec-world';

export type QuintHarnessWorld = {
  readonly s: OpenHarness;
  readonly quiet: OpenHarness;
  readonly ctx: TraceContext;
  readonly memo: Map<string, unknown>;
  readonly calls: string[];
};

const SETTLE_MS = 15_000;
const SETTLE_STEP_MS = 100;
const settleLogger = createLogger({
  name: 'harness-quint-world',
  now: () => 0,
});

export function useQuintHarness(openHarness: OpenPackageHarness): void {
  setQuintWorld<QuintHarnessWorld>({
    create: async (ctx) => {
      const calls: string[] = [];
      const opened = await openHarness();
      return {
        s: recordingRun(opened, calls),
        quiet: opened,
        ctx,
        memo: new Map(),
        calls,
      };
    },
    dispose: (w) => w.quiet[Symbol.asyncDispose](),
    calls: (w) => w.calls,
    isHostLimit,
    settle: async (w, matches, opts) => {
      await w.quiet
        .until(() => matches(), {
          maxMs: SETTLE_MS,
          stepMs: opts.stepMs ?? SETTLE_STEP_MS,
        })
        .catch((error: unknown) => {
          settleLogger.debug('quint world settle stopped before matching', {
            cause: String(error),
          });
        });
    },
  });
}
