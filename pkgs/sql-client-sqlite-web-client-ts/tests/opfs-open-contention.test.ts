import { expect, test } from 'bun:test';
import { OpfsSahPoolBackend } from '@pkgs/sql-client-sqlite-web-client-ts/opfs-sah-pool-backend';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

// regression: opfs-locked-initializer-deletes-pending-work
test('failed pool initialization explicitly preserves existing offline work', async () => {
  let options: unknown;
  const locked = new Error(
    'InvalidStateError: The object is in an invalid state.'
  );
  const sqlite = await sqlite3InitModule();
  const backend = new OpfsSahPoolBackend(sqlite, (input) => {
    options = input;
    return Promise.reject(locked);
  });
  await expect(backend.open('user_740c685e6cc0')).rejects.toBe(locked);
  expect(options).toMatchObject({
    preserveOnInitFailure: true,
    clearOnInit: false,
  });
});
