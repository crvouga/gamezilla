import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  type Setter,
} from 'solid-js';
import type { SchemaRow } from './sql-schema-query';
import {
  listProductHarnessTables,
  loadColumnNamesByTable,
} from './sql-schema-query';

export type SchemaWakeSubscribe = (
  listener: (label: string) => void
) => () => void;

export type SchemaIndex = {
  readonly tables: () => readonly SchemaRow[];
  readonly columnsByTable: () => Readonly<Record<string, readonly string[]>>;
  readonly allColumns: () => readonly string[];
  readonly status: () => 'loading' | 'ready' | 'error';
  readonly error: () => string | null;
  readonly refresh: () => void;
};

export function useSchemaIndex(args: {
  readonly sqlClient: Accessor<SqlClient>;
  readonly active: Accessor<boolean>;
  readonly reloadToken?: Accessor<number>;
  readonly subscribeDomainWake?: Accessor<SchemaWakeSubscribe | undefined>;
}): SchemaIndex {
  const { sqlClient, reloadToken, subscribeDomainWake } = args;
  const active = createMemo(() => args.active());
  const timers = useTimers();
  const [tables, setTables] = createSignal<readonly SchemaRow[]>([]);
  const [columnsByTable, setColumnsByTable] = createSignal<
    Readonly<Record<string, readonly string[]>>
  >({});
  const [status, setStatus] = createSignal<SchemaStatus>('loading');
  const [errorMsg, setErrorMsg] = createSignal<string | null>(null);
  const reload = reloadToken ?? (() => 0);

  const load = createSchemaLoader({
    setTables,
    setColumnsByTable,
    setStatus,
    setErrorMsg,
  });

  const refresh = (): void => {
    if (active()) load(sqlClient());
  };

  createEffect(
    () => (active() ? { token: reload(), client: sqlClient() } : null),
    (wanted) => {
      if (wanted !== null) load(wanted.client);
    }
  );

  refreshOnDomainWake({ active, subscribeDomainWake, timers, refresh });

  const allColumns = createMemo(() => uniqueColumns(columnsByTable()));

  return {
    tables,
    columnsByTable,
    allColumns,
    status,
    error: errorMsg,
    refresh,
  };
}

type SchemaStatus = 'loading' | 'ready' | 'error';

type SchemaSetters = {
  readonly setTables: Setter<readonly SchemaRow[]>;
  readonly setColumnsByTable: Setter<
    Readonly<Record<string, readonly string[]>>
  >;
  readonly setStatus: Setter<SchemaStatus>;
  readonly setErrorMsg: Setter<string | null>;
};

function createSchemaLoader(
  setters: SchemaSetters
): (client: SqlClient) => void {
  const { setTables, setColumnsByTable, setStatus, setErrorMsg } = setters;
  let gen = 0;
  return (client) => {
    const my = ++gen;
    setStatus((prev) => (prev === 'ready' ? prev : 'loading'));
    void (async () => {
      try {
        const nextTables = await listProductHarnessTables(client);
        const columnResult = await loadColumnNamesByTable(
          client,
          nextTables.map((t) => t.name)
        );
        if (my !== gen) return;
        setTables(nextTables);
        setColumnsByTable(columnResult.columns);
        if (columnResult.failure !== null) {
          setStatus('error');
          setErrorMsg(columnResult.failure);
          return;
        }
        setStatus('ready');
        setErrorMsg(null);
      } catch (err) {
        if (my !== gen) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    })();
  };
}

function refreshOnDomainWake(args: {
  readonly active: Accessor<boolean>;
  readonly subscribeDomainWake:
    | Accessor<SchemaWakeSubscribe | undefined>
    | undefined;
  readonly timers: Timers;
  readonly refresh: () => void;
}): void {
  const { active, subscribeDomainWake, timers, refresh } = args;
  createEffect(
    () => (active() ? subscribeDomainWake?.() : undefined),
    (subscribe) => {
      if (subscribe === undefined) return;
      let handle: unknown = null;
      const unsub = subscribe(() => {
        if (handle != null) timers.clearTimeout(handle);
        handle = timers.setTimeout(() => refresh(), 50);
      });
      return () => {
        unsub();
        if (handle != null) timers.clearTimeout(handle);
      };
    }
  );
}

function uniqueColumns(
  columnsByTable: Readonly<Record<string, readonly string[]>>
): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const cols of Object.values(columnsByTable)) {
    for (const c of cols) {
      if (seen.has(c)) continue;
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}
