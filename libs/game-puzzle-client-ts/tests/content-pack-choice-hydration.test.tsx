import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { useContentPackChoiceReady } from '@libs/game-puzzle-client-ts/use-content-pack-choice-ready';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { type Accessor, createSignal, flush } from 'solid-js';

function unused(): never {
  throw new Error('this test only reads the cached puzzle revisions');
}

function bindingOf(value: unknown): string | number | null {
  if (typeof value === 'string' || typeof value === 'number' || value === null)
    return value;
  throw new Error(`unsupported query binding ${String(value)}`);
}

function cacheOnlyEngine(db: Database, listeners: Set<() => void>): SyncEngine {
  return {
    db: {
      connect: unused,
      disconnect: unused,
      query: unused,
      run: unused,
      transaction: unused,
      prepare: unused,
    },
    watch: <T extends Record<string, unknown>>(query: Sql<T>) => ({
      getSnapshot: (): readonly T[] =>
        db
          .query<T, (string | number | null)[]>(query.sql)
          .all(...query.values.map(bindingOf)),
      getHydrated: () => true,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }),
    openQuery: unused,
    connect: unused,
    disconnect: unused,
    clearLocalData: unused,
    waitForFirstSync: unused,
    refreshQueries: unused,
    subscribeQuery: unused,
    subscribeQueries: unused,
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
    mutationOutcome: unused,
    mutationFeedback: unused,
    listRejections: unused,
    unheardRefusals: unused,
    pendingMutationCount: unused,
    wakeUploads: unused,
    notifyLocalMutation: unused,
    ensurePush: unused,
    openOperation: unused,
    blobs: { put: unused },
    cancelUnacceptedMutation: unused,
    registerMutationDrain: unused,
  };
}

// regression: published-pack-start-before-membership-hydration
test('a published or platform pack uses its cached edition without derived membership rows', () => {
  using db = new Database(':memory:');
  db.run(`CREATE TABLE puzzle_content_revisions (
    id TEXT, definition TEXT, deleted_at TEXT
  )`);
  const listeners = new Set<() => void>();
  const engine = cacheOnlyEngine(db, listeners);
  const [pack, setPack] = createSignal<string | null>('published-pack');
  const [puzzle, setPuzzle] = createSignal('first-puzzle');
  let ready: Accessor<boolean> = () => {
    throw new Error('Not mounted');
  };
  const Probe = () => {
    ready = useContentPackChoiceReady(puzzle, pack);
    return null;
  };
  renderWithI18n(() => (
    <SyncEngineProvider value={engine}>
      <Probe />
    </SyncEngineProvider>
  ));
  expect(ready()).toBe(false);
  db.run('INSERT INTO puzzle_content_revisions VALUES (?, ?, NULL)', [
    'published-pack',
    JSON.stringify({
      items: [{ puzzleId: 'first', revisionId: 'first-puzzle' }],
    }),
  ]);
  for (const listener of listeners) listener();
  flush();
  expect(ready()).toBe(true);
  setPuzzle('second-puzzle');
  flush();
  expect(ready()).toBe(false);
  setPuzzle('first-puzzle');
  db.run("UPDATE puzzle_content_revisions SET deleted_at = '2026-11-01'");
  for (const listener of listeners) listener();
  flush();
  expect(ready()).toBe(false);

  setPack('bundled:sokoban:starter:edition');
  flush();
  expect(ready()).toBe(false);
  db.run('INSERT INTO puzzle_content_revisions VALUES (?, ?, NULL)', [
    'bundled:sokoban:starter:edition',
    JSON.stringify({
      items: [{ puzzleId: 'first', revisionId: 'first-puzzle' }],
    }),
  ]);
  for (const listener of listeners) listener();
  flush();
  expect(ready()).toBe(true);
  setPack(null);
  flush();
  expect(ready()).toBe(true);
});
