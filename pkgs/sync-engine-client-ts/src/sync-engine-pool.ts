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

function isSyncEnginePool(value: unknown): value is SyncEnginePool {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'ready' in value &&
    value.ready instanceof Map &&
    'pending' in value &&
    value.pending instanceof Map &&
    'releaseGeneration' in value &&
    typeof value.releaseGeneration === 'number'
  );
}

function readGlobalPool(globalKey: string): SyncEnginePool | undefined {
  const value: unknown = Reflect.get(globalThis, globalKey);
  return isSyncEnginePool(value) ? value : undefined;
}

function getOrInitPool(globalKey: string): SyncEnginePool {
  const existing = readGlobalPool(globalKey);
  if (existing !== undefined) {
    if (existing.opChain === undefined) {
      existing.opChain = Promise.resolve();
    }
    return existing;
  }
  const created = createPool();
  Reflect.set(globalThis, globalKey, created);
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

function assertGenerationCurrent(
  pool: SyncEnginePool,
  generationAtStart: number
): void {
  if (generationAtStart !== pool.releaseGeneration) {
    throw new Error('sync-engine-pool: getOrCreate aborted after releaseAll');
  }
}

async function disposeStaleEngine(engine: SyncEngine): Promise<void> {
  await engine.disconnect().catch(() => undefined);
  await engine.db.disconnect().catch(() => undefined);
}

function startCreate(
  pool: SyncEnginePool,
  databaseName: string,
  create: () => Promise<SyncEngine>,
  generationAtStart: number
): Promise<SyncEngine> {
  const created = create().then(
    async (engine) => {
      pool.pending.delete(databaseName);
      if (generationAtStart !== pool.releaseGeneration) {
        await disposeStaleEngine(engine);
        assertGenerationCurrent(pool, generationAtStart);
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
}

async function runGetOrCreate(
  pool: SyncEnginePool,
  databaseName: string,
  create: () => Promise<SyncEngine>,
  generationAtStart: number
): Promise<SyncEngine> {
  assertGenerationCurrent(pool, generationAtStart);
  await deactivatePrevious(pool, databaseName);
  assertGenerationCurrent(pool, generationAtStart);

  const ready = pool.ready.get(databaseName);
  if (ready !== undefined) {
    pool.activeName = databaseName;
    return ready;
  }

  const pending = pool.pending.get(databaseName);
  if (pending !== undefined) return pending;

  return startCreate(pool, databaseName, create, generationAtStart);
}

async function disconnectEngines(
  engines: readonly SyncEngine[]
): Promise<void> {
  for (const engine of engines) {
    await engine.disconnect();
    await engine.db.disconnect();
  }
}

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
      const run = (): Promise<SyncEngine> =>
        runGetOrCreate(pool, databaseName, create, generationAtStart);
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
      const cleanup = disconnectEngines(engines);
      pool.opChain = Promise.allSettled([pool.opChain, cleanup]).then(
        () => undefined
      );
      await cleanup;
    },
  };
}
