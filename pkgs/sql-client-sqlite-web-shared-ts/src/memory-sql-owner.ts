import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { SqlOwner } from './sql-owner';

export function createMemorySqlOwner(args: {
  readonly dbName: string;
}): SqlOwner {
  let client: SqlClientImplMockingbirdSqlite | null = null;
  void args.dbName;

  return {
    open: async () => {
      if (client !== null) {
        try {
          await client.disconnect();
        } catch {}
      }
      client = SqlClientImplMockingbirdSqlite.open();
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
    },
  };
}

export function isMemorySqlClient(client: SqlClient): boolean {
  return client instanceof SqlClientImplMockingbirdSqlite;
}
