import { withFrameworkQueries } from '@pkgs/sync-engine-results-shared-ts/with-framework-queries';
import { withFrameworkMutations } from '@pkgs/sync-engine-shared-ts/with-framework-mutations';
import type { CreateLocalSyncEngineOptions } from './sync-engine-port';

export function withFrameworkOptions(
  options: CreateLocalSyncEngineOptions
): CreateLocalSyncEngineOptions {
  const queryRegistry = withFrameworkQueries(
    options.queryRegistry ?? options.push?.queryRegistry ?? {}
  );
  return {
    ...options,
    mutationRegistry: withFrameworkMutations(options.mutationRegistry),
    queryRegistry,
    ...(options.push === undefined
      ? {}
      : { push: { ...options.push, queryRegistry } }),
  };
}
