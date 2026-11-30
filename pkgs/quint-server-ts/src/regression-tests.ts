import { test } from 'bun:test';
import { decodeItfTrace } from '@pkgs/quint-shared-ts/itf';
import type { QuintBinding } from '@pkgs/quint-shared-ts/registry';
import { quintWorld } from '@pkgs/quint-shared-ts/registry';
import { replayTrace } from '@pkgs/quint-shared-ts/replay';
import type { RunModelOptions } from './bun-test';
import type { RecordObligation } from './model-evidence';
import { decide } from './model-evidence';
import type { TraceRun } from './trace-runs';
import { runContext, runName, runObligation } from './trace-runs';
import { traceTimeout } from './wall-io';

export function registerRegressionTraces(input: {
  readonly options: RunModelOptions;
  readonly binding: QuintBinding<unknown>;
  readonly mine: (index: number, run: TraceRun) => boolean;
  readonly record: RecordObligation;
  readonly runs: readonly TraceRun[];
}): void {
  for (const [index, regression] of (
    input.binding.regressions ?? []
  ).entries()) {
    for (const run of input.runs) {
      if (!input.mine(index, run)) continue;
      const body = () => {
        const timeout = traceTimeout(input.binding.timeoutMs);
        return decide({
          record: input.record,
          id: runObligation(`regression:${regression.id}`, run),
          layer: 'implementation',
          body: async () => {
            await replayTrace({
              ctx: runContext(
                {
                  packageName: input.options.packageName,
                  specUri: input.options.specUri,
                  model: input.binding.model,
                  trace: index + 1,
                  seed: regression.seed,
                  testId: `${input.binding.model}.${regression.id}`,
                  title: regression.title,
                },
                run
              ),
              trace: decodeItfTrace(regression.itf),
              world: quintWorld(),
              binding: input.binding,
              ...(timeout.signal === undefined
                ? {}
                : { abandoned: timeout.signal }),
            });
            return 'the product agreed with the pinned history at every step';
          },
        }).finally(timeout.clear);
      };
      const name = runName(
        `regression ${regression.id}: ${regression.title}`,
        run
      );
      if (input.binding.timeoutMs === undefined) test(name, body);
      else test(name, body, input.binding.timeoutMs);
    }
  }
}
