import type { ResultQueryRunner } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  ComputedResult,
  ResultQueryDef,
} from '@pkgs/sync-engine-shared-ts/result-query';

export type QueryImplementation<P, R> = {
  readonly allowAnon?: boolean;
  readonly authorize?: (ctx: QueryCtx, params: P) => Promise<boolean>;
  readonly run: (ctx: QueryCtx, params: P) => Promise<R | ComputedResult<R>>;
};

export function implementQuery<N extends string, P, R>(
  contract: ResultQueryDef<N, P, R>,
  implementation: QueryImplementation<P, R>
): ResultQueryRunner<P, R> {
  return { contract, ...implementation };
}
