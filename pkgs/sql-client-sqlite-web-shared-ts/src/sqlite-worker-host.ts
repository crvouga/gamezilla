import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type {
  SqliteWorkerOp,
  SqliteWorkerOpenResult,
  SqliteWorkerOps,
  SqliteWorkerPort,
  SqliteWorkerRequest,
  SqliteWorkerResponse,
} from './protocol';
import { isSqliteWorkerRequest } from './protocol';
import { serializeError } from './rpc';
import { sqlFromWire } from './sql-wire';

export type SqliteWorkerDatabase = SqlClient & {
  exportDatabaseBytes: () => Uint8Array;
  importDatabaseBytes: (bytes: Uint8Array) => void | Promise<void>;
};

export type SqliteWorkerOpenedDatabase = SqliteWorkerOpenResult & {
  readonly db: SqliteWorkerDatabase;
};

export type SqliteWorkerBackend = {
  open: (dbName: string) => Promise<SqliteWorkerOpenedDatabase>;
  wipe: (dbName: string) => Promise<void>;
};

export type SqliteWorkerHost = {
  handle: (request: SqliteWorkerRequest) => Promise<SqliteWorkerResponse>;
  dispose: () => Promise<void>;
};

type SqliteWorkerResult = SqliteWorkerOps[SqliteWorkerOp]['result'];

function unknownOpError(request: { readonly op?: unknown }): Error {
  return new Error(`SQLite worker: unknown op "${String(request.op)}"`);
}

class SqliteWorkerHostImpl implements SqliteWorkerHost {
  private opened: SqliteWorkerOpenedDatabase | null = null;

  constructor(private readonly backend: SqliteWorkerBackend) {}

  private requireDb(): SqliteWorkerDatabase {
    if (this.opened === null) {
      throw new Error('SQLite worker: database is not open');
    }
    return this.opened.db;
  }

  private async open(dbName: string): Promise<SqliteWorkerOpenResult> {
    await this.closeDb();
    const opened = await this.backend.open(dbName);
    this.opened = opened;
    return { persistent: opened.persistent, vfs: opened.vfs };
  }

  private async closeDb(): Promise<void> {
    const opened = this.opened;
    if (opened === null) return;
    this.opened = null;
    await opened.db.disconnect();
  }

  private async importOp(bytes: Uint8Array): Promise<null> {
    await this.requireDb().importDatabaseBytes(bytes);
    return null;
  }

  private async closeOp(): Promise<null> {
    await this.closeDb();
    return null;
  }

  private async resetOp(dbName: string): Promise<null> {
    await this.closeDb();
    await this.backend.wipe(dbName);
    return null;
  }

  private async dispatch(
    request: SqliteWorkerRequest
  ): Promise<SqliteWorkerResult> {
    switch (request.op) {
      case 'open':
        return this.open(request.args.dbName);
      case 'query':
        return this.requireDb().query(sqlFromWire(request.args));
      case 'run':
        return this.requireDb().run(sqlFromWire(request.args));
      case 'exportBytes':
        return this.requireDb().exportDatabaseBytes();
      case 'importBytes':
        return this.importOp(request.args.bytes);
      case 'close':
        return this.closeOp();
      case 'resetStore':
        return this.resetOp(request.args.dbName);
      default:
        throw unknownOpError(request);
    }
  }

  async handle(request: SqliteWorkerRequest): Promise<SqliteWorkerResponse> {
    try {
      const result = await this.dispatch(request);
      return { id: request.id, ok: true, result };
    } catch (error: unknown) {
      return { id: request.id, ok: false, error: serializeError(error) };
    }
  }

  dispose(): Promise<void> {
    return this.closeDb();
  }
}

export function createSqliteWorkerHost(
  backend: SqliteWorkerBackend
): SqliteWorkerHost {
  return new SqliteWorkerHostImpl(backend);
}

export function attachSqliteWorkerHost(
  port: SqliteWorkerPort,
  host: SqliteWorkerHost
): () => void {
  let tail: Promise<unknown> = Promise.resolve();
  port.onmessage = (event) => {
    const data = event.data;
    if (!isSqliteWorkerRequest(data)) return;
    tail = tail.then(
      async () => {
        port.postMessage(await host.handle(data));
      },
      async () => {
        port.postMessage(await host.handle(data));
      }
    );
  };
  return () => {
    port.onmessage = null;
  };
}
