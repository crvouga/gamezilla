import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSqliteWorker } from '@pkgs/sql-client-sqlite-web-client-ts/spawn-sqlite-worker';
import { SQLITE_SNAPSHOT_WORKER_URL } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';

test('spawn adopts an early snapshot worker', () => {
  const saved = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => {
        saved.set(key, value);
      },
      removeItem: (key: string) => {
        saved.delete(key);
      },
    },
  });
  const url = URL.createObjectURL(
    new Blob(['self.onmessage = () => undefined;'], {
      type: 'text/javascript',
    })
  );
  const worker = new Worker(url);
  const channel = new MessageChannel();
  globalThis.__iosSnapshotWarm = {
    worker,
    port: channel.port1,
    failed: false,
  };
  try {
    const adopted = spawnSqliteWorker('user_adopt', SQLITE_SNAPSHOT_WORKER_URL);
    expect(adopted).toBe(worker);
  } finally {
    worker.terminate();
    channel.port1.close();
    channel.port2.close();
    URL.revokeObjectURL(url);
    globalThis.__iosSnapshotWarm = undefined;
  }
});

test('the iOS document-start script paints without starting a worker', () => {
  const source = readFileSync(
    join(
      import.meta.dirname,
      '../../../apps/product-client-ts/ios/App/App/CapacitorView.swift'
    ),
    'utf8'
  );
  expect(source).not.toContain('new Worker(');
  expect(source).not.toContain('__iosSnapshotWarm');
  expect(source).toContain('__iosLobbyCounts');
});
