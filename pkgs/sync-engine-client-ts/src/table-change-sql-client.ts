import type {
  PreparedStatement,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

function changedTable(sqlText: string): string | null {
  const match =
    /\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+["`[]?([a-z_][a-z0-9_]*)/iu.exec(
      sqlText
    );
  return match?.[1] ?? null;
}

function recordChange(changed: Set<string>, query: Sql<unknown>): void {
  const table = changedTable(query.sql);
  if (table !== null) changed.add(table);
}

function trackedPrepared<T extends Record<string, unknown>>(
  prepared: PreparedStatement<T>,
  query: Sql<T>,
  changed: Set<string>,
  emit: () => void
): PreparedStatement<T> {
  return {
    query: (params) => prepared.query(params),
    run: async (params) => {
      const result = await prepared.run(params);
      recordChange(changed, query);
      emit();
      return result;
    },
  };
}

function transactionClient(db: SqlClient, changed: Set<string>): SqlClient {
  const tracked: SqlClient = {
    connect: () => db.connect(),
    disconnect: () => Promise.resolve(),
    query: async (query) => {
      const result = await db.query(query);
      recordChange(changed, query);
      return result;
    },
    run: async (query) => {
      const result = await db.run(query);
      recordChange(changed, query);
      return result;
    },
    prepare: (query) =>
      trackedPrepared(db.prepare(query), query, changed, () => undefined),
    transaction: async (fn) => fn(tracked),
  };
  return tracked;
}

export function createTableChangeSqlClient(
  db: SqlClient,
  bus: TableChangeBus
): SqlClient {
  return {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    query: async (query) => {
      const result = await db.query(query);
      const table = changedTable(query.sql);
      if (table !== null) bus.emit([table]);
      return result;
    },
    run: async (query) => {
      const result = await db.run(query);
      const table = changedTable(query.sql);
      if (table !== null) bus.emit([table]);
      return result;
    },
    prepare: (query) => {
      const changed = new Set<string>();
      return trackedPrepared(db.prepare(query), query, changed, () => {
        bus.emit([...changed]);
        changed.clear();
      });
    },
    transaction: async (fn) => {
      const changed = new Set<string>();
      const result = await db.transaction(async (tx) =>
        fn(transactionClient(tx, changed))
      );
      bus.emit([...changed]);
      return result;
    },
  };
}

export function relayExternalDbChanges(args: {
  readonly subscribe: ((listener: () => void) => () => void) | undefined;
  readonly bus: TableChangeBus;
  readonly tables: readonly string[];
}): (() => void) | null {
  if (args.subscribe === undefined) return null;
  return args.subscribe(() => {
    args.bus.emit(args.tables);
  });
}

export type TableChangeListener = (tables: ReadonlySet<string>) => void;

export function createTableChangeBus() {
  const listeners = new Set<TableChangeListener>();
  return {
    subscribe(listener: TableChangeListener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(tables: readonly string[]): void {
      if (tables.length === 0) return;
      const set = new Set(tables);
      for (const listener of listeners) listener(set);
    },
  };
}

export type TableChangeBus = ReturnType<typeof createTableChangeBus>;
