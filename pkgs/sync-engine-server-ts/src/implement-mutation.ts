import type {
  Authorize,
  Execute,
  MutationExecutor,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { ServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';

export type MutationImplementation<A, R> = {
  readonly authorize?: Authorize<A>;
  readonly execute: Execute<A, R>;
};

export function implementMutation<N extends string, A, R>(
  contract: ServerMutation<N, A, R>,
  implementation: MutationImplementation<NoInfer<A>, NoInfer<R>>
): MutationExecutor<A, R> {
  return { contract, ...implementation };
}
