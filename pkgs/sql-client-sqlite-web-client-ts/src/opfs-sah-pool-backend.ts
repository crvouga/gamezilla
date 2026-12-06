// @io-wall-ok dynamic
import type {
  Sqlite3Static,
  WasmDatabase,
} from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import { Oo1SqlClient } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import type {
  SqliteWorkerBackend,
  SqliteWorkerOpenedDatabase,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-host';
import { assertDatabaseName } from '@pkgs/sql-root-shared-ts/assert-database-name';

type SahPoolUtil = Awaited<ReturnType<Sqlite3Static['installOpfsSAHPoolVfs']>>;

export type OpfsSahPool = {
  readonly openDb: (filename: string) => WasmDatabase;
  readonly pauseVfs: () => void;
  readonly unpauseVfs: () => Promise<void>;
  readonly importDb: (filename: string, bytes: Uint8Array) => Promise<unknown>;
  readonly wipeFiles: () => Promise<void>;
  readonly addCapacity?: (n: number) => Promise<number>;
};

export type InstallOpfsSahPool = (
  opts: Parameters<Sqlite3Static['installOpfsSAHPoolVfs']>[0]
) => Promise<OpfsSahPool>;

function poolFromSahUtil(util: SahPoolUtil): OpfsSahPool {
  return {
    openDb: (filename) => new util.OpfsSAHPoolDb(filename),
    pauseVfs: () => {
      util.pauseVfs();
    },
    unpauseVfs: async () => {
      await util.unpauseVfs();
    },
    importDb: (filename, bytes) => util.importDb(filename, bytes),
    wipeFiles: () => util.wipeFiles(),
    addCapacity: (n) => util.addCapacity(n),
  };
}

export const OPFS_SAH_POOL_ROOT = '/sqlite-web';

const DESKTOP_POOL_CAPACITY = 6;
const IOS_POOL_CAPACITY = 1;
const IOS_WEBKIT = /iPhone|iPad|iPod/;
const DESKTOP_PRAGMAS =
  'PRAGMA journal_mode=PERSIST; PRAGMA synchronous=NORMAL';
const IOS_PRAGMAS =
  'PRAGMA journal_mode=MEMORY; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY';

const IOS_POOL_GENERATION = '1';

export type OpfsSahPoolPlan = {
  readonly capacity: number;
  readonly pragmas: string;
  readonly generation: string;
};

export function opfsSahPoolPlan(userAgent: string): OpfsSahPoolPlan {
  if (IOS_WEBKIT.test(userAgent)) {
    return {
      capacity: IOS_POOL_CAPACITY,
      pragmas: IOS_PRAGMAS,
      generation: IOS_POOL_GENERATION,
    };
  }
  return {
    capacity: DESKTOP_POOL_CAPACITY,
    pragmas: DESKTOP_PRAGMAS,
    generation: '',
  };
}

function readUserAgent(): string {
  if (typeof navigator === 'undefined') return '';
  return navigator.userAgent;
}

function poolIsFull(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('SAH pool is full');
}

function openPrepared(
  util: OpfsSahPool,
  filename: string,
  pragmas: string
): WasmDatabase {
  const handle = util.openDb(filename);
  try {
    handle.exec(pragmas);
    return handle;
  } catch (error) {
    handle.close();
    util.pauseVfs();
    throw error;
  }
}

export function opfsSahPoolDirectory(dbName: string, generation = ''): string {
  assertDatabaseName(dbName);
  const prefix = generation.length > 0 ? `${generation}/` : '';
  return `${OPFS_SAH_POOL_ROOT}/${prefix}${dbName}`;
}

export function opfsSahPoolVfsName(dbName: string): string {
  assertDatabaseName(dbName);
  return `sahpool-${dbName}`;
}

function poolDbFilename(dbName: string): string {
  return `/${dbName}.sqlite3`;
}

export class OpfsSahPoolBackend implements SqliteWorkerBackend {
  private pools = new Map<string, OpfsSahPool>();

  constructor(
    private readonly sqlite3: Sqlite3Static,
    private readonly installPool: InstallOpfsSahPool = (opts) =>
      sqlite3.installOpfsSAHPoolVfs(opts).then(poolFromSahUtil),
    private readonly userAgent: string = readUserAgent()
  ) {}

  private plan(): OpfsSahPoolPlan {
    return opfsSahPoolPlan(this.userAgent);
  }

  private async pool(dbName: string): Promise<OpfsSahPool> {
    const existing = this.pools.get(dbName);
    if (existing !== undefined) {
      await existing.unpauseVfs();
      return existing;
    }
    const plan = this.plan();
    const util = await this.installPool({
      directory: opfsSahPoolDirectory(dbName, plan.generation),
      name: opfsSahPoolVfsName(dbName),
      initialCapacity: plan.capacity,
      clearOnInit: false,
      preserveOnInitFailure: true,
    });
    this.pools.set(dbName, util);
    return util;
  }

  private async openDatabase(
    util: OpfsSahPool,
    filename: string
  ): Promise<WasmDatabase> {
    const pragmas = this.plan().pragmas;
    try {
      return openPrepared(util, filename, pragmas);
    } catch (error) {
      const grow = util.addCapacity;
      if (!poolIsFull(error) || grow === undefined) throw error;
      await util.unpauseVfs();
      await grow(1);
      return openPrepared(util, filename, pragmas);
    }
  }

  async open(dbName: string): Promise<SqliteWorkerOpenedDatabase> {
    const util = await this.pool(dbName);
    const filename = poolDbFilename(dbName);
    const db = new Oo1SqlClient({
      sqlite3: this.sqlite3,
      db: await this.openDatabase(util, filename),
      onDisconnect: () => {
        util.pauseVfs();
      },
      reopenFromBytes: async (bytes) => {
        await util.importDb(filename, bytes);
        return this.openDatabase(util, filename);
      },
    });
    return { db, persistent: true, vfs: opfsSahPoolVfsName(dbName) };
  }

  async wipe(dbName: string): Promise<void> {
    const util = await this.pool(dbName);
    try {
      await util.wipeFiles();
    } finally {
      util.pauseVfs();
    }
  }
}

type OpfsGlobals = {
  readonly navigator?: {
    readonly storage?: { readonly getDirectory?: unknown };
  };
  readonly FileSystemFileHandle?: { readonly prototype: object };
};

export function isOpfsSahPoolSupported(
  realm: OpfsGlobals = globalThis
): boolean {
  return (
    typeof realm.navigator?.storage?.getDirectory === 'function' &&
    realm.FileSystemFileHandle !== undefined &&
    'createSyncAccessHandle' in realm.FileSystemFileHandle.prototype
  );
}
