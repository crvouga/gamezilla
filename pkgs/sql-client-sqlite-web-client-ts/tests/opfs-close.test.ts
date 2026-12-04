import { expect, test } from 'bun:test';
import type { OpfsSahPool } from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import { OpfsSahPoolBackend } from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

// regression: opfs-close-keeps-pool-handles
test('closing the database releases pool handles before the next open reacquires them', async () => {
  const sqlite = await sqlite3InitModule();
  const events: string[] = [];
  const pool: OpfsSahPool = {
    openDb: () => {
      events.push('open');
      const db = new sqlite.oo1.DB(':memory:');
      return new Proxy(db, {
        get(target, property) {
          if (property === 'exec') {
            return (statement: string) => {
              expect(statement).toContain('synchronous=NORMAL');
              return target.exec(statement);
            };
          }
          if (property === 'close') {
            return () => {
              events.push('close');
              target.close();
            };
          }
          return Reflect.get(target, property, target);
        },
      });
    },
    pauseVfs: () => {
      events.push('pause');
    },
    unpauseVfs: () => {
      events.push('unpause');
      return Promise.resolve();
    },
    importDb: () => Promise.resolve(0),
    wipeFiles: () => Promise.resolve(),
  };
  const backend = new OpfsSahPoolBackend(sqlite, () => Promise.resolve(pool));
  const first = await backend.open('user_740c685e6cc0');
  await first.db.disconnect();
  expect(events).toEqual(['open', 'close', 'pause']);
  const second = await backend.open('user_740c685e6cc0');
  expect(events).toEqual(['open', 'close', 'pause', 'unpause', 'open']);
  await second.db.disconnect();
});
