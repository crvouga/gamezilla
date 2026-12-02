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

// The part of an installed OPFS pool that this backend uses. Tests supply their
// own pool through the same shape, without an sqlite-wasm utility object.
export type OpfsSahPool = {
  readonly openDb: (filename: string) => WasmDatabase;
  readonly pauseVfs: () => void;
  readonly unpauseVfs: () => Promise<void>;
  readonly importDb: (filename: string, bytes: Uint8Array) => Promise<unknown>;
  readonly wipeFiles: () => Promise<void>;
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
  };
}

export const OPFS_SAH_POOL_ROOT = '/sqlite-web';

const INITIAL_POOL_CAPACITY = 6;

export function opfsSahPoolDirectory(dbName: string): string {
  assertDatabaseName(dbName);
  return `${OPFS_SAH_POOL_ROOT}/${dbName}`;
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
      sqlite3.installOpfsSAHPoolVfs(opts).then(poolFromSahUtil)
  ) {}

  private async pool(dbName: string): Promise<OpfsSahPool> {
    const existing = this.pools.get(dbName);
    if (existing !== undefined) {
      await existing.unpauseVfs();
      return existing;
    }
    const util = await this.installPool({
      directory: opfsSahPoolDirectory(dbName),
      name: opfsSahPoolVfsName(dbName),
      initialCapacity: INITIAL_POOL_CAPACITY,
      clearOnInit: false,
      preserveOnInitFailure: true,
    });
    this.pools.set(dbName, util);
    return util;
  }

  async open(dbName: string): Promise<SqliteWorkerOpenedDatabase> {
    const util = await this.pool(dbName);
    const filename = poolDbFilename(dbName);
    const openDb = (): WasmDatabase => {
      const handle = util.openDb(filename);
      try {
        handle.exec('PRAGMA journal_mode=PERSIST; PRAGMA synchronous=NORMAL');
        return handle;
      } catch (error) {
        handle.close();
        util.pauseVfs();
        throw error;
      }
    };
    const db = new Oo1SqlClient({
      sqlite3: this.sqlite3,
      db: openDb(),
      onDisconnect: () => {
        util.pauseVfs();
      },
      reopenFromBytes: async (bytes) => {
        await util.importDb(filename, bytes);
        return openDb();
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
