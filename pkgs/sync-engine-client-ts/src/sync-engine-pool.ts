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
  return (
    typeof value === 'object' &&
    value !== null &&
    'ready' in value &&
    'pending' in value &&
    'activeName' in value &&
    'opChain' in value &&
    'releaseGeneration' in value
  );
}

function getOrInitPool(globalKey: string): SyncEnginePool {
  const existing: unknown = Reflect.get(globalThis, globalKey);
  if (isSyncEnginePool(existing)) return existing;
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

async function discardStaleEngine(
  pool: SyncEnginePool,
  engine: SyncEngine,
  generationAtStart: number
): Promise<void> {
  if (generationAtStart === pool.releaseGeneration) return;
  await engine.disconnect().catch(() => undefined);
  await engine.db.disconnect().catch(() => undefined);
  assertGenerationCurrent(pool, generationAtStart);
}

function startCreation(
  pool: SyncEnginePool,
  databaseName: string,
  create: () => Promise<SyncEngine>,
  generationAtStart: number
): Promise<SyncEngine> {
  const created = create().then(
    async (engine) => {
      pool.pending.delete(databaseName);
      await discardStaleEngine(pool, engine, generationAtStart);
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

  return startCreation(pool, databaseName, create, generationAtStart);
}

function enqueueOperation(
  pool: SyncEnginePool,
  run: () => Promise<SyncEngine>
): Promise<SyncEngine> {
  const result = pool.opChain.then(run, run);
  pool.opChain = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

async function disconnectEngines(
  engines: readonly SyncEngine[]
): Promise<void> {
  for (const engine of engines) {
    await engine.disconnect();
    await engine.db.disconnect();
  }
}

async function releasePool(pool: SyncEnginePool): Promise<void> {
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
    getOrCreate(databaseName, create) {
      const pool = resolvePool();
      const generationAtStart = pool.releaseGeneration;
      return enqueueOperation(pool, () =>
        runGetOrCreate(pool, databaseName, create, generationAtStart)
      );
    },
    releaseAll() {
      return releasePool(resolvePool());
    },
  };
}
