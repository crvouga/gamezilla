import { Database } from 'bun:sqlite';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type {
  SyncEngine,
  WatchSubscription,
} from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';
import { syncEngineDouble } from './sync-engine-double';

type Row = Record<string, unknown>;
type Binding = string | number | null;

function bindingOf(value: unknown): Binding {
  if (typeof value === 'string' || typeof value === 'number' || value === null)
    return value;
  throw new Error(`unsupported query binding ${String(value)}`);
}

/** Creates `name` with the union of the rows' columns and inserts them. */
function createTable(db: Database, name: string, rows: readonly Row[]): void {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  db.run(`CREATE TABLE ${name} (${columns.join(', ')})`);
  const placeholders = columns.map(() => '?').join(', ');
  const insert = `INSERT INTO ${name} (${columns.join(', ')}) VALUES (${placeholders})`;
  for (const row of rows) {
    db.run(
      insert,
      columns.map((column) => bindingOf(row[column] ?? null))
    );
  }
}

function readRows<T extends Record<string, unknown>>(
  db: Database,
  query: Sql<T>
): readonly T[] {
  return db.query<T, Binding[]>(query.sql).all(...query.values.map(bindingOf));
}

/**
 * A local engine whose tables hold `tables` and whose reads stay empty until
 * `answer()` hydrates it. Reads run real SQL against those tables.
 */
export function slowLocalEngine(
  tables: Readonly<Record<string, readonly Row[]>>
) {
  const db = new Database(':memory:');
  for (const [name, rows] of Object.entries(tables))
    createTable(db, name, rows);
  let hydrated = false;
  const listeners = new Set<() => void>();
  const subscribed: string[] = [];
  const engine: SyncEngine = {
    ...syncEngineDouble(),
    watch: <T extends Record<string, unknown>>(
      query: Sql<T>
    ): WatchSubscription<readonly T[]> => ({
      getSnapshot: () => (hydrated ? readRows(db, query) : []),
      getHydrated: () => hydrated,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }),
    subscribeQueries: (queries) => {
      subscribed.push(...queries.map((query) => query.name));
      return { unsubscribe: () => undefined, ready: Promise.resolve(true) };
    },
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
  };
  return {
    Provider: (props: { readonly children: JSX.Element }): JSX.Element => (
      <SyncEngineProvider value={engine}>{props.children}</SyncEngineProvider>
    ),
    subscribed: (): readonly string[] => subscribed,
    answer: (): void => {
      hydrated = true;
      for (const listener of listeners) listener();
      flush();
    },
  };
}
