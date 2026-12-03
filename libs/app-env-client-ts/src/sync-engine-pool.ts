import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { createSyncEnginePool } from '@pkgs/sync-engine-client-ts/sync-engine-pool';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { traceBrowserStartup } from './browser-boundaries';
import type { CreateAppLocalSyncEnginePoolArgs } from './create-local-sync-engine';

export type AppSyncEnginePool = {
  readonly getOrCreate: (
    args: CreateAppLocalSyncEnginePoolArgs
  ) => Promise<SyncEngine>;
  readonly mutationRegistry: () => Promise<MutationRegistry>;
  readonly peekReady: (databaseName: string) => SyncEngine | null;
  readonly releaseAll: () => Promise<void>;
};

const LOCAL_ENGINE = deferredModule(() => import('./create-local-sync-engine'));

function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= load();
    return pending;
  };
}

export function createAppSyncEnginePool(options: {
  readonly globalKey?: string | undefined;
  readonly loadMutations: () => Promise<MutationRegistry>;
}): AppSyncEnginePool {
  const pool = createSyncEnginePool(
    options.globalKey === undefined ? {} : { globalKey: options.globalKey }
  );
  const loadMutations = once(() =>
    traceBrowserStartup('client.boot.registry', options.loadMutations)
  );
  LOCAL_ENGINE.load().catch(() => undefined);
  return {
    getOrCreate: async (args) => {
      return traceBrowserStartup('client.boot.pool', () =>
        pool.getOrCreate(args.databaseName, async () => {
          const [mutations, engine] = await Promise.all([
            loadMutations(),
            LOCAL_ENGINE.load(),
          ]);
          return engine.createAppLocalSyncEngine({
            ...args,
            mutationRegistry: mutations,
          });
        })
      );
    },
    mutationRegistry: () => loadMutations(),
    peekReady: (databaseName) => pool.peekReady(databaseName),
    releaseAll: () => pool.releaseAll(),
  };
}
