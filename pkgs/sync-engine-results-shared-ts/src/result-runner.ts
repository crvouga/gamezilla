import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type {
  QueryCtx,
  QueryRegistry,
} from '@pkgs/sync-engine-shared-ts/queries-types';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  ComputedResult,
  ResultQueryDef,
} from '@pkgs/sync-engine-shared-ts/result-query';

type RunnerAuthorize<P> = {
  bivarianceHack(ctx: QueryCtx, params: P): Promise<boolean>;
}['bivarianceHack'];

type RunnerRun<P, R> = {
  bivarianceHack(ctx: QueryCtx, params: P): Promise<R | ComputedResult<R>>;
}['bivarianceHack'];

export type ResultQueryRunner<P = unknown, R = unknown> = {
  readonly contract: ResultQueryDef<string, P, R>;
  readonly allowAnon?: boolean;
  readonly authorize?: RunnerAuthorize<P>;
  readonly run: RunnerRun<P, R>;
};

export type ResultRunnerRegistry = Readonly<
  Record<string, ResultQueryRunner<unknown, unknown>>
>;

export function resultRunnerRegistry(
  runners: readonly ResultQueryRunner<unknown, unknown>[]
): ResultRunnerRegistry {
  const out: Record<string, ResultQueryRunner<unknown, unknown>> = {};
  for (const runner of runners) {
    const name = runner.contract.name;
    assert.ok(out[name] === undefined, `Duplicate result runner: ${name}`);
    out[name] = runner;
  }
  return out;
}

export function assertRunnersMatchContracts(
  queries: QueryRegistry,
  runners: ResultRunnerRegistry
): void {
  for (const def of Object.values(queries)) {
    if (!isResultQuery(def)) continue;
    const runner = runners[def.name];
    assert.ok(
      runner !== undefined,
      `Result query ${def.name} has no server runner`
    );
    assert.ok(
      runner.contract === def,
      `Result query ${def.name}: runner implements a different contract`
    );
  }
  for (const name of Object.keys(runners)) {
    const def = queries[name];
    assert.ok(
      def !== undefined && isResultQuery(def),
      `Result runner ${name} has no registered result contract`
    );
  }
}
