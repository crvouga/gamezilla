import { expect, test } from 'bun:test';
import type { SqliteWorkerPort } from '@pkgs/sql-client-sqlite-web-shared-ts/protocol';
import { attachInitializingSqliteWorkerHost } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-startup';

// regression: sqlite-worker-initialization-rejection-hides-cause
test('an early open receives the WASM initialization error instead of timing out', async () => {
  const responses: unknown[] = [];
  const answered = Promise.withResolvers<void>();
  const port: SqliteWorkerPort = {
    onmessage: null,
    postMessage: (message) => {
      responses.push(message);
      answered.resolve();
    },
  };
  const error = new TypeError('Failed to fetch sqlite3.wasm');
  attachInitializingSqliteWorkerHost(port, async () => {
    throw error;
  });
  port.onmessage?.(
    new MessageEvent('message', {
      data: { id: 'open_1', op: 'open', args: { dbName: 'user_a' } },
    })
  );
  await answered.promise;
  expect(responses).toEqual([
    {
      id: 'open_1',
      ok: false,
      error: expect.objectContaining({
        name: 'TypeError',
        message: 'Failed to fetch sqlite3.wasm',
      }),
    },
  ]);
});
