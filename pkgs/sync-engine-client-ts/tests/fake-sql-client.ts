import type {
  RunResult,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { isRowRecords } from '@pkgs/sync-engine-client-ts/shared-watch-registry';

export type FakeSqlHandlers = {
  readonly query: (
    statement: Sql<Record<string, unknown>>
  ) => Promise<Record<string, unknown>[]>;
  readonly run: (statement: Sql<unknown>) => Promise<RunResult>;
};

/** A SqlClient whose reads and writes are answered by the given handlers. */
export function fakeSqlClient(handlers: FakeSqlHandlers): SqlClient {
  const client: SqlClient = {
    connect: async () => undefined,
    disconnect: async () => undefined,
    query: async <T extends Record<string, unknown>>(statement: Sql<T>) => {
      const rows = await handlers.query(statement);
      if (!isRowRecords<T>(rows)) {
        throw new TypeError('fake query answered a non-row value');
      }
      return rows;
    },
    run: handlers.run,
    transaction: async (fn) => fn(client),
    prepare: () => {
      throw new Error('fake SQL client does not prepare statements');
    },
  };
  return client;
}
