// @io-wall-ok dynamic
import type { SyncEngine } from './sync-engine-port';

export type SyncEnginePool = {
  readonly ready: Map<string, SyncEngine>;
  readonly pending: Map<string, Promise<SyncEngine>>;
  activeName: string | null;
  opChain: Promise<void>;
  releaseGeneration: number;
};

export type CreateSyncEnginePoolOptions = {
  readonly globalKey?: string;
};

function createPool(): SyncEnginePool {
  return {
    ready: new Map(),
    pending: new Map(),
    activeName: null,
    opChain: Promise.resolve(),
    releaseGeneration: 0,
  };
}

function getOrInitPool(globalKey: string): SyncEnginePool {
  const global = globalThis as typeof globalThis &
    Record<string, SyncEnginePool | undefined>;
  const existing = global[globalKey];
  if (existing !== undefined) {
    if (existing.opChain === undefined) {
      existing.opChain = Promise.resolve();
    }
    return existing;
  }
  const created = createPool();
  global[globalKey] = created;
  return created;
}

async function deactivatePrevious(
  pool: SyncEnginePool,
  nextName: string
): Promise<void> {
  if (pool.activeName === null || pool.activeName === nextName) return;
  const previousName = pool.activeName;
  const previous = pool.ready.get(previousName);
  pool.activeName = null;
  if (previous === undefined) return;
  await previous.disconnect();
  await previous.db.disconnect();
  pool.ready.delete(previousName);
}

export type SyncEnginePoolApi = {
  readonly peekReady: (databaseName: string) => SyncEngine | null;
  readonly getOrCreate: (
    databaseName: string,
    create: () => Promise<SyncEngine>
  ) => Promise<SyncEngine>;
  readonly releaseAll: () => Promise<void>;
};

export function createSyncEnginePool(
  options: CreateSyncEnginePoolOptions = {}
): SyncEnginePoolApi {
  let ownPool: SyncEnginePool | null = null;
  const resolvePool = (): SyncEnginePool => {
    if (options.globalKey !== undefined) {
      return getOrInitPool(options.globalKey);
    }
    ownPool ??= createPool();
    return ownPool;
  };
  return {
    peekReady(databaseName) {
      return resolvePool().ready.get(databaseName) ?? null;
    },
    async getOrCreate(databaseName, create) {
      const pool = resolvePool();
      const generationAtStart = pool.releaseGeneration;
      const assertCurrent = (): void => {
        if (generationAtStart !== pool.releaseGeneration) {
          throw new Error(
            'sync-engine-pool: getOrCreate aborted after releaseAll'
          );
        }
      };

      const run = async (): Promise<SyncEngine> => {
        assertCurrent();
        await deactivatePrevious(pool, databaseName);
        assertCurrent();

        const ready = pool.ready.get(databaseName);
        if (ready !== undefined) {
          pool.activeName = databaseName;
          return ready;
        }

        const pending = pool.pending.get(databaseName);
        if (pending !== undefined) return pending;

        const created = create().then(
          async (engine) => {
            pool.pending.delete(databaseName);
            if (generationAtStart !== pool.releaseGeneration) {
              await engine.disconnect().catch(() => undefined);
              await engine.db.disconnect().catch(() => undefined);
              assertCurrent();
            }
            pool.ready.set(databaseName, engine);
            pool.activeName = databaseName;
            return engine;
          },
          (error: unknown) => {
            pool.pending.delete(databaseName);
            throw error;
          }
        );
        pool.pending.set(databaseName, created);
        return created;
      };

      const result = pool.opChain.then(run, run);
      pool.opChain = result.then(
        () => undefined,
        () => undefined
      );
      return result;
    },
    async releaseAll() {
      const pool = resolvePool();
      pool.releaseGeneration += 1;
      const engines = [...pool.ready.values()];
      pool.ready.clear();
      pool.pending.clear();
      pool.activeName = null;
      const cleanup = (async () => {
        for (const engine of engines) {
          await engine.disconnect();
          await engine.db.disconnect();
        }
      })();
      pool.opChain = Promise.allSettled([pool.opChain, cleanup]).then(
        () => undefined
      );
      await cleanup;
    },
  };
}
