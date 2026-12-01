// @io-wall-ok filesystem process
import { unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';

let bunSqlOwnerSeq = 0;

export function createBunSqlOwner(args: {
  readonly dbName: string;
  readonly path?: string;
}): SqlOwner {
  const path =
    args.path ??
    join(
      tmpdir(),
      `sql-owner-${args.dbName}-${process.pid}-${++bunSqlOwnerSeq}.db`
    );
  let client: SqlClientImplBunSqlite | null = null;

  return {
    open: async () => {
      if (client !== null) {
        try {
          await client.disconnect();
        } catch {}
      }
      client = SqlClientImplBunSqlite.open(path);
      await client.connect();
      return client;
    },
    close: async () => {
      if (client === null) return;
      try {
        await client.disconnect();
      } catch {}
      client = null;
    },
    release: () => undefined,
    resetStore: async () => {
      if (client !== null) {
        try {
          await client.disconnect();
        } catch {}
        client = null;
      }
      try {
        unlinkSync(path);
      } catch {}
      for (const suffix of ['-wal', '-shm', '-journal'] as const) {
        try {
          unlinkSync(`${path}${suffix}`);
        } catch {}
      }
    },
  };
}

export function isBunSqlClient(client: SqlClient): boolean {
  return client instanceof SqlClientImplBunSqlite;
}
