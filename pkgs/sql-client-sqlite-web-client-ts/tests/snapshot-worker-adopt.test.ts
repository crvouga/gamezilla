import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  snapshotWorkerBootstrap,
  spawnSqliteWorker,
} from '@pkgs/sql-client-sqlite-web-client-ts/spawn-sqlite-worker';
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

test('snapshot bootstrap sets the flag before importing the worker', () => {
  const href = 'https://localhost/sql-workers/sqlite-worker.js?snapshot=1';
  const source = snapshotWorkerBootstrap(href);
  const flag = source.indexOf('globalThis.__iosSnapshotWorker=true');
  const load = source.indexOf('await import(');
  expect(flag).toBeGreaterThanOrEqual(0);
  expect(load).toBeGreaterThan(flag);
  expect(source).toContain(JSON.stringify(href));
  expect(source).toContain('__iosSnapshotPort');
});

test('blob bootstrap captures the snapshot port before the module runs', async () => {
  const probe = URL.createObjectURL(
    new Blob(
      [
        'postMessage({flag:globalThis.__iosSnapshotWorker===true});',
        'const port=await globalThis.__iosSnapshotPort;',
        'postMessage({port:port instanceof MessagePort});',
      ],
      { type: 'text/javascript' }
    )
  );
  const boot = URL.createObjectURL(
    new Blob([snapshotWorkerBootstrap(probe)], { type: 'text/javascript' })
  );
  const worker = new Worker(boot, { type: 'module' });
  const messages: unknown[] = [];
  const done = new Promise<void>((resolve) => {
    worker.onmessage = (event: MessageEvent) => {
      messages.push(event.data);
      if (messages.length < 2) return;
      resolve();
    };
  });
  const channel = new MessageChannel();
  worker.postMessage({ kind: 'snapshot-store' }, [channel.port2]);
  try {
    await done;
    expect(messages[0]).toEqual({ flag: true });
    expect(messages[1]).toEqual({ port: true });
  } finally {
    worker.terminate();
    channel.port1.close();
    channel.port2.close();
    URL.revokeObjectURL(probe);
    URL.revokeObjectURL(boot);
  }
});
