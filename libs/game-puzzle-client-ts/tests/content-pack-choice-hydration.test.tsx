import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { useContentPackChoiceReady } from '@libs/game-puzzle-client-ts/use-content-pack-choice-ready';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { type Accessor, createSignal, flush } from 'solid-js';

// regression: published-pack-start-before-membership-hydration
test('a published or platform pack uses its cached edition without derived membership rows', () => {
  using db = new Database(':memory:');
  db.run(`CREATE TABLE puzzle_content_revisions (
    id TEXT, definition TEXT, deleted_at TEXT
  )`);
  const listeners = new Set<() => void>();
  const engine = {
    watch: (query: { sql: string; values: readonly unknown[] }) => ({
      getSnapshot: () => db.query(query.sql).all(...(query.values as string[])),
      getHydrated: () => true,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }),
    status: { getSnapshot: () => INITIAL_SYNC_STATUS },
  } as unknown as SyncEngine;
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
  // A platform pack waits for its row like any other: nothing ships in code.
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
