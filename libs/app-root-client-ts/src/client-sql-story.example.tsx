import { NotebookStoreProvider } from '@pkgs/harness-console-client-ts/notebook-store-context';
import { SqlNotebookPane } from '@pkgs/harness-console-client-ts/sql-notebook-pane';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import type { JSX } from '@solidjs/web';

function createStorySqlClient(tables: readonly string[]): SqlClient {
  const client: SqlClient = {
    connect: () => Promise.resolve(),
    disconnect: () => Promise.resolve(),
    query: <T extends Record<string, unknown>>(query: { sql: string }) =>
      Promise.resolve(
        (query.sql.includes('sqlite_master')
          ? tables.map((name) => ({ type: 'table', name }))
          : []) as unknown as T[]
      ),
    run: () => Promise.resolve({ changes: 0, lastInsertRowid: 0 }),
    transaction: (fn) => fn(client),
    prepare: () => ({
      query: () => Promise.resolve([]),
      run: () => Promise.resolve({ changes: 0, lastInsertRowid: 0 }),
    }),
  };
  return client;
}

export function StorySqlNotebook(props: {
  readonly tables: readonly string[];
}): JSX.Element {
  const ids = createHarnessIds('client-sql-story');
  return (
    <IdProvider createId={ids.createId} random={ids.random}>
      <NotebookStoreProvider store={new ObjectStoreImplInMemory()}>
        <SqlNotebookPane
          sqlClient={createStorySqlClient(props.tables)}
          nodeId="client"
        />
      </NotebookStoreProvider>
    </IdProvider>
  );
}
