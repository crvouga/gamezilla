import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

function unusedPrepare(): never {
  throw new Error('prepare is not used by this test');
}

export function fakeSqlClient(overrides: Partial<SqlClient> = {}): SqlClient {
  const client: SqlClient = {
    connect: async () => undefined,
    disconnect: async () => undefined,
    query: async () => [],
    run: async () => ({ changes: 1, lastInsertRowid: 0 }),
    transaction: (body) => body(client),
    prepare: unusedPrepare,
    ...overrides,
  };
  return client;
}
