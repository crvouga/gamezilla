import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { createSyncEnginePool } from '@pkgs/sync-engine-client-ts/sync-engine-pool';
import { traceBrowserStartup } from './browser-boundaries';
/**
 * One local engine per identity-scoped database. The engine's code (its
 * SQL capture, merge and upload) is not part of the opening: it starts
 * loading when the pool is created, alongside the database it opens.
 */

import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { CreateAppLocalSyncEnginePoolArgs } from './create-local-sync-engine';

export type AppSyncEnginePool = {
  readonly getOrCreate: (
    args: CreateAppLocalSyncEnginePoolArgs
  ) => Promise<SyncEngine>;
  /** Product mutation registry (loaded with the first engine). */
  readonly mutationRegistry: () => Promise<MutationRegistry>;
  /**
   * Ready engine for `databaseName`, or `null` (never requested / still
   * booting). Sync read for harness snapshot drains; never creates an engine.
   */
  readonly peekReady: (databaseName: string) => SyncEngine | null;
  /** Soft-stop all engines and close each SqlClient (releases web OPFS). */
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

/**
 * Builds an app sync-engine pool. Production passes a stable `globalKey` so the
 * pool survives HMR / re-imports; harnesses omit it for an isolated per-session pool
 * (owned by the simulation, never a process singleton).
 */
export function createAppSyncEnginePool(options: {
  readonly globalKey?: string | undefined;
  /** The composed subs' writes, loaded with the first engine. */
  readonly loadMutations: () => Promise<MutationRegistry>;
}): AppSyncEnginePool {
  const pool = createSyncEnginePool(
    options.globalKey === undefined ? {} : { globalKey: options.globalKey }
  );
  const loadMutations = once(() =>
    traceBrowserStartup('client.boot.registry', options.loadMutations)
  );
  // Needed as soon as an identity is bound: fetched now, in parallel with
  // the database, rather than after it. A failure is retried on first use.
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
