import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  orderedWorkerPosts,
  SNAPSHOT_WORKER_MARKER,
  snapshotWorkerScript,
} from '@pkgs/sql-client-sqlite-web-client-ts/spawn-sqlite-worker';

test('the snapshot blob marks snapshot mode and keeps OPFS disabled', () => {
  const script = snapshotWorkerScript(
    'const href = globalThis.location.href; const url = import.meta.url;'
  );
  expect(script.startsWith(SNAPSHOT_WORKER_MARKER)).toBe(true);
  expect(script).toContain('opfs-disable');
  expect(script).toContain('opfs-wl-disable');
  expect(script).toContain('snapshot');
  expect(script).not.toContain('globalThis.location.href');
  expect(script).not.toContain('import.meta');
});

test('the snapshot handshake is delivered before later worker posts', () => {
  const ordered = orderedWorkerPosts([
    { message: { op: 'open' }, transfer: [] },
    { message: { kind: 'snapshot-store' }, transfer: [] },
  ]);
  expect(ordered[0]?.message).toEqual({ kind: 'snapshot-store' });
  expect(ordered[1]?.message).toEqual({ op: 'open' });
});

test('the snapshot worker trusts the blob marker before its url', () => {
  const entry = readFileSync(
    join(import.meta.dirname, '../src/sqlite-worker-entry.ts'),
    'utf8'
  );
  const spawn = readFileSync(
    join(import.meta.dirname, '../src/spawn-sqlite-worker.ts'),
    'utf8'
  );
  expect(entry).toContain('__iosSnapshotWorker');
  expect(entry).not.toContain('import(');
  expect(spawn).toContain('new Blob([');
  expect(spawn).not.toContain('import(');
});

test('a marked blob worker reports snapshot mode', async () => {
  const source = snapshotWorkerScript(
    'postMessage({marked:globalThis.__iosSnapshotWorker===true});'
  );
  const blob = new Blob([source], { type: 'text/javascript' });
  const worker = new Worker(URL.createObjectURL(blob));
  try {
    const marked = await new Promise((resolve, reject) => {
      worker.onmessage = (event) => {
        resolve(event.data);
      };
      worker.onerror = () => {
        reject(new Error('snapshot worker failed'));
      };
    });
    expect(marked).toEqual({ marked: true });
  } finally {
    worker.terminate();
  }
});
