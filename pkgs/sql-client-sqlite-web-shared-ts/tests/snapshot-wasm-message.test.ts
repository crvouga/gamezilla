import { expect, test } from 'bun:test';
import { wasmBytesFromSnapshotMessage } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';

test('a snapshot handshake keeps the wasm bytes', () => {
  const wasm = new Uint8Array([9, 8, 7]).buffer;
  const bytes = wasmBytesFromSnapshotMessage({
    kind: 'snapshot-store',
    wasm,
  });
  expect(bytes).toEqual(new Uint8Array([9, 8, 7]));
  expect(
    wasmBytesFromSnapshotMessage({ kind: 'snapshot-store' })
  ).toBeUndefined();
});
