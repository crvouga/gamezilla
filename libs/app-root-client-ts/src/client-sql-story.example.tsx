import { NotebookStoreProvider } from '@pkgs/harness-console-client-ts/notebook-store-context';
import { SqlNotebookPane } from '@pkgs/harness-console-client-ts/sql-notebook-pane';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { createInMemorySqlClient } from '@pkgs/sql-client-root-shared-ts/impl-in-memory';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import type { JSX } from '@solidjs/web';

export function StorySqlNotebook(): JSX.Element {
  const ids = createHarnessIds('client-sql-story');
  return (
    <IdProvider createId={ids.createId} random={ids.random}>
      <NotebookStoreProvider store={new ObjectStoreImplInMemory()}>
        <SqlNotebookPane
          sqlClient={createInMemorySqlClient()}
          nodeId="client"
        />
      </NotebookStoreProvider>
    </IdProvider>
  );
}
