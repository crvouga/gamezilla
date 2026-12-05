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
import type { StandardSchemaV1 } from '@standard-schema/spec';

type RunnerAuthorize<P> = {
  bivarianceHack(ctx: QueryCtx, params: P): Promise<boolean>;
}['bivarianceHack'];

type RunnerRun<P, R> = {
  bivarianceHack(ctx: QueryCtx, params: P): Promise<R | ComputedResult<R>>;
}['bivarianceHack'];

export type ExternalReadOptions<T> = {
  readonly key: string;
  readonly result: StandardSchemaV1<unknown, T>;
  readonly maxAgeMs: number;
  readonly maxStaleMs?: number;
  readonly timeoutMs?: number;
};

export type ExternalRead<T> = {
  readonly value: T;
  readonly asOfMs: number;
  readonly origin: 'provider' | 'cache' | 'stale';
};

export type ExternalReads = {
  readonly read: <T>(
    options: ExternalReadOptions<T>,
    load: () => Promise<T>
  ) => Promise<ExternalRead<T>>;
  readonly invalidate: (key: string) => void;
};

export type ComposeCtx = QueryCtx & { readonly external: ExternalReads };

type RunnerCompose<P, R> = {
  bivarianceHack(ctx: ComposeCtx, params: P): Promise<R | ComputedResult<R>>;
}['bivarianceHack'];

type RunnerBase<P, R> = {
  readonly contract: ResultQueryDef<string, P, R>;
  readonly allowAnon?: boolean;
  readonly authorize?: RunnerAuthorize<P>;
};

export type SnapshotRunner<P, R> = RunnerBase<P, R> & {
  readonly run: RunnerRun<P, R>;
  readonly compose?: never;
  readonly singleStatement?: boolean;
};

export type ComposedRunner<P, R> = RunnerBase<P, R> & {
  readonly compose: RunnerCompose<P, R>;
  readonly run?: never;
};

export type ResultQueryRunner<P = unknown, R = unknown> =
  | SnapshotRunner<P, R>
  | ComposedRunner<P, R>;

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
