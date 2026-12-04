import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { spawnSqliteWorker } from '@pkgs/sql-client-sqlite-web-client-ts/spawn-sqlite-worker';
import type { SqliteWorkerSqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import { createSqliteWorkerSqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-sql-owner';
import type { Value } from '@pkgs/sql-root-shared-ts/sql';
import { Sql } from '@pkgs/sql-root-shared-ts/sql';

export type SqlHostRunResult = {
  readonly lastInsertRowId: number;
  readonly changes: number;
};

export type SqlHostApi = {
  open: (dbName: string) => Promise<void>;
  close: () => Promise<void>;
  query: (
    sql: string,
    values?: readonly unknown[]
  ) => Promise<Record<string, unknown>[]>;
  run: (sql: string, values?: readonly unknown[]) => Promise<SqlHostRunResult>;
  resetStore: () => Promise<void>;
};

function isSqlValue(value: unknown): value is Value {
  return (
    value === undefined ||
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'object'
  );
}

function toSqlValues(values: readonly unknown[]): Value[] {
  return values.map((value) => {
    if (!isSqlValue(value)) {
      throw new Error('sql-host: unsupported bind value');
    }
    return value;
  });
}

function makeSql(
  statement: string,
  values: readonly unknown[]
): Sql<Record<string, unknown>> {
  return new Sql(statement.split('?'), toSqlValues(values));
}

const hostLogger = createLogger({ name: 'sql-host', now: wallClock.now });

function createSqlHost(): SqlHostApi {
  let owner: SqliteWorkerSqlOwner | null = null;
  let client: SqlClient | null = null;

  const requireClient = (): SqlClient => {
    if (client === null) throw new Error('sql-host: open() was not called');
    return client;
  };

  const close = async (): Promise<void> => {
    const live = owner;
    client = null;
    owner = null;
    if (live === null) return;
    await live.close();
  };

  return {
    open: async (dbName) => {
      await close();
      const next = createSqliteWorkerSqlOwner({
        dbName,
        timers: wallTimers,
        spawnWorker: (name) => spawnSqliteWorker(name),
        logger: hostLogger,
      });
      owner = next;
      client = await next.open();
    },
    close,
    query: (sql, values = []) => requireClient().query(makeSql(sql, values)),
    run: async (sql, values = []) => {
      const result = await requireClient().run(makeSql(sql, values));
      return {
        lastInsertRowId: Number(result.lastInsertRowid),
        changes: result.changes,
      };
    },
    resetStore: async () => {
      const live = owner;
      client = null;
      owner = null;
      if (live === null) return;
      await live.resetStore();
    },
  };
}

declare global {
  var __sqlHost: SqlHostApi | undefined;
}

globalThis.__sqlHost = createSqlHost();
window.parent.postMessage({ type: 'ready', source: 'sql-host' }, '*');
