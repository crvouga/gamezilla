import { expect, test } from 'bun:test';
import type { OpfsSahPool } from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import {
  OpfsSahPoolBackend,
  opfsSahPoolDirectory,
  opfsSahPoolPlan,
} from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import type { WasmDatabase } from '@pkgs/sql-client-sqlite-web-shared-ts/oo1-sql-client';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

test('a desktop pool keeps a persistent journal and spare files', () => {
  const plan = opfsSahPoolPlan('Mozilla/5.0 (Macintosh)');
  expect(plan).toEqual({
    capacity: 6,
    pragmas: [
      'PRAGMA journal_mode=PERSIST',
      'PRAGMA synchronous=NORMAL',
      'PRAGMA temp_store=MEMORY',
      'PRAGMA cache_size=-16384',
    ].join('; '),
    generation: '',
  });
  expect(opfsSahPoolDirectory('user_740c685e6cc0', plan.generation)).toBe(
    '/sqlite-web/user_740c685e6cc0'
  );
});

test('an iPhone pool keeps one file and an in-memory journal', () => {
  const plan = opfsSahPoolPlan(IPHONE);
  expect(plan).toEqual({
    capacity: 1,
    pragmas:
      'PRAGMA journal_mode=MEMORY; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY',
    generation: '1',
  });
  expect(opfsSahPoolDirectory('user_740c685e6cc0', plan.generation)).toBe(
    '/sqlite-web/1/user_740c685e6cc0'
  );
});

function memoryDb(
  sqlite: Awaited<ReturnType<typeof sqlite3InitModule>>,
  exec: (statement: string, db: WasmDatabase) => void
): WasmDatabase {
  const db = new sqlite.oo1.DB(':memory:');
  return new Proxy(db, {
    get(target, property) {
      if (property === 'exec') {
        return (statement: string) => exec(statement, target);
      }
      if (property === 'close') return () => target.close();
      return Reflect.get(target, property, target);
    },
  });
}

test('an iPhone open installs one slot and retries when that slot is full', async () => {
  const sqlite = await sqlite3InitModule();
  const events: string[] = [];
  let capacity = 0;
  const pool: OpfsSahPool = {
    openDb: () =>
      memoryDb(sqlite, (statement, db) => {
        events.push(
          `exec:${statement.includes('MEMORY') ? 'memory' : 'other'}`
        );
        if (events.filter((event) => event.startsWith('exec:')).length === 1) {
          throw new Error('SAH pool is full. Cannot create file');
        }
        db.exec(statement);
      }),
    pauseVfs: () => {
      events.push('pause');
    },
    unpauseVfs: () => {
      events.push('unpause');
      return Promise.resolve();
    },
    importDb: () => Promise.resolve(0),
    wipeFiles: () => Promise.resolve(),
    addCapacity: (n) => {
      events.push(`grow:${n}`);
      return Promise.resolve(n);
    },
  };
  let directory = '';
  const backend = new OpfsSahPoolBackend(
    sqlite,
    (opts) => {
      capacity = opts.initialCapacity ?? 0;
      directory = opts.directory ?? '';
      return Promise.resolve(pool);
    },
    IPHONE
  );
  const opened = await backend.open('user_740c685e6cc0');
  expect(capacity).toBe(1);
  expect(directory).toBe('/sqlite-web/1/user_740c685e6cc0');
  expect(events).toEqual([
    'exec:memory',
    'pause',
    'unpause',
    'grow:1',
    'exec:memory',
  ]);
  await opened.db.disconnect();
});
