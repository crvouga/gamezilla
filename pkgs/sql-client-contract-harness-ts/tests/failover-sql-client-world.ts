import type { FailoverSqlClientOptions } from '@pkgs/sql-client-root-shared-ts/failover-sql-client';
import { createFailoverSqlClient } from '@pkgs/sql-client-root-shared-ts/failover-sql-client';
import type { FaultInjectingSqlClient } from '@pkgs/sql-client-root-shared-ts/fault-injecting-sql-client';
import { createFaultInjectingSqlClient } from '@pkgs/sql-client-root-shared-ts/fault-injecting-sql-client';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type Row = { k: string; v: string };

export const READ_ALL = sql<Row>`SELECT k, v FROM kv ORDER BY k`;
const CREATE = sql`CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT)`;

export async function createSchema(client: SqlClient): Promise<void> {
  await client.run(CREATE);
}

export function insert(k: string, v: string) {
  return sql`INSERT INTO kv (k, v) VALUES (${k}, ${v})`;
}

export function manualTimers() {
  let nextId = 0;
  const pending = new Map<number, { fn: () => void; at: number }>();
  let now = 0;
  return {
    setTimeout: (fn: () => void, ms: number): unknown => {
      nextId += 1;
      pending.set(nextId, { fn, at: now + ms });
      return nextId;
    },
    clearTimeout: (handle: unknown): void => {
      if (typeof handle === 'number') pending.delete(handle);
    },
    advance: (ms: number): void => {
      now += ms;
      for (const [id, timer] of [...pending]) {
        if (timer.at <= now) {
          pending.delete(id);
          timer.fn();
        }
      }
    },
    pending: () => pending.size,
  };
}

export const opened: SqlClient[] = [];

export type World = {
  readonly faulty: FaultInjectingSqlClient;
  readonly client: ReturnType<typeof createFailoverSqlClient>;
  readonly fallbacksOpened: () => number;
  readonly failovers: unknown[];
};

export async function world(
  overrides: Partial<FailoverSqlClientOptions> = {}
): Promise<World> {
  const faulty = faultyMockingbird();
  await faulty.client.connect();
  await createSchema(faulty.client);
  await faulty.client.run(insert('a', 'stored'));
  let fallbacks = 0;
  const failovers: unknown[] = [];
  const client = createFailoverSqlClient({
    primary: faulty.client,
    openFallback: async () => {
      fallbacks += 1;
      const fallback = SqlClientImplMockingbirdSqlite.open();
      await fallback.connect();
      opened.push(fallback);
      return fallback;
    },
    prepareFallback: createSchema,
    onFailover: (reason) => failovers.push(reason),
    ...overrides,
  });
  return { faulty, client, fallbacksOpened: () => fallbacks, failovers };
}

export function faultyMockingbird(): FaultInjectingSqlClient {
  return createFaultInjectingSqlClient(SqlClientImplMockingbirdSqlite.open());
}
