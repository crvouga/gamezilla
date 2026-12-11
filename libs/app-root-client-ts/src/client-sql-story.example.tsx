import { NotebookStoreProvider } from '@pkgs/harness-console-client-ts/notebook-store-context';
import { SqlNotebookPane } from '@pkgs/harness-console-client-ts/sql-notebook-pane';
import { writeUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createInMemorySqlClient } from '@pkgs/sql-client-root-shared-ts/impl-in-memory';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import type { JSX } from '@solidjs/web';

type Row = Record<string, unknown>;

export type StorySqlTable = {
  readonly name: string;
  readonly rows: readonly Row[];
};

export const STORY_PROFILE_ROWS: readonly Row[] = [
  { username: 'avery', rating: 1684, games_played: 212, is_guest: 0 },
  { username: 'QuietOtter482', rating: 1502, games_played: 37, is_guest: 1 },
  { username: 'mirela_k', rating: 1471, games_played: 98, is_guest: 0 },
  { username: 'jonas', rating: 1230, games_played: 12, is_guest: 0 },
];

function isRowList<T extends Row>(value: readonly Row[]): value is T[] {
  return value.every((row) => typeof row === 'object' && row !== null);
}

function storyRows(tables: readonly StorySqlTable[], text: string): Row[] {
  if (text.includes('sqlite_master'))
    return tables.map((table) => ({ type: 'table', name: table.name }));
  const pragma = /table_info\((\w+)\)/.exec(text);
  if (pragma) {
    const rows = tables.find((table) => table.name === pragma[1])?.rows ?? [];
    return Object.keys(rows[0] ?? {}).map((name) => ({ name }));
  }
  const from = /\bfrom\s+(\w+)/i.exec(text);
  const table = tables.find((candidate) => candidate.name === from?.[1]);
  if (table === undefined)
    throw new Error(`no such table: ${from?.[1] ?? 'unknown'}`);
  return [...table.rows];
}

export function createStorySqlClient(
  tables: readonly StorySqlTable[]
): SqlClient {
  const query = async <T extends Row>(statement: Sql<T>): Promise<T[]> => {
    const rows = storyRows(tables, statement.sql);
    if (!isRowList<T>(rows)) throw new Error('story rows must be records');
    return rows;
  };
  const client: SqlClient = {
    ...createInMemorySqlClient(),
    query,
    transaction: async (fn) => fn(client),
  };
  return client;
}

export function StorySqlNotebook(props: {
  readonly tables?: readonly StorySqlTable[] | undefined;

  readonly cells?: readonly string[] | undefined;
}): JSX.Element {
  const ids = createHarnessIds('client-sql-story');
  const store = new ObjectStoreImplInMemory();
  const cells = props.cells;
  if (cells !== undefined)
    void writeUtf8(
      store,
      'client.json',
      JSON.stringify({
        version: 1,
        nodeId: 'client',
        cells: cells.map((sql, index) => ({
          id: `story-cell-${String(index)}`,
          sql,
          live: true,
        })),
      }),
      'application/json'
    );
  return (
    <IdProvider createId={ids.createId} random={ids.random}>
      <NotebookStoreProvider store={store}>
        <SqlNotebookPane
          sqlClient={
            props.tables === undefined
              ? createInMemorySqlClient()
              : createStorySqlClient(props.tables)
          }
          nodeId="client"
        />
      </NotebookStoreProvider>
    </IdProvider>
  );
}
