import { withFrameworkQueries } from '@pkgs/sync-engine-results-shared-ts/with-framework-queries';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { withFrameworkMutations } from '@pkgs/sync-engine-shared-ts/with-framework-mutations';
import type { CreateLocalSyncEngineOptions } from './sync-engine-port';

export type MutationRegistrySource =
  | MutationRegistry
  | (() => Promise<MutationRegistry>);

export async function resolveMutationRegistry(
  source: MutationRegistrySource
): Promise<MutationRegistry> {
  return typeof source === 'function' ? await source() : source;
}

export type ResolvedLocalSyncEngineOptions = Omit<
  CreateLocalSyncEngineOptions,
  'mutationRegistry' | 'loadMutationRegistry'
> & {
  readonly mutationRegistry: MutationRegistrySource;
};

export function withFrameworkOptions(
  options: CreateLocalSyncEngineOptions
): ResolvedLocalSyncEngineOptions {
  const queryRegistry = withFrameworkQueries(
    options.queryRegistry ?? options.push?.queryRegistry ?? {}
  );
  let cached: Promise<MutationRegistry> | null = null;
  const loadMutationRegistry = options.loadMutationRegistry;
  const mutationRegistry: MutationRegistrySource =
    options.mutationRegistry !== undefined
      ? withFrameworkMutations(options.mutationRegistry)
      : () => {
          cached ??= (
            loadMutationRegistry?.() ?? Promise.resolve<MutationRegistry>({})
          ).then(withFrameworkMutations);
          return cached;
        };
  return {
    ...options,
    mutationRegistry,
    queryRegistry,
    ...(options.push === undefined
      ? {}
      : { push: { ...options.push, queryRegistry } }),
  };
}
