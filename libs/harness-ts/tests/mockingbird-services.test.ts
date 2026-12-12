import { expect, test } from 'bun:test';
import { createHarnessObjectStore } from '@libs/harness-ts/mockingbird-object-store';
import { readObjectBytes } from '@pkgs/object-store-root-shared-ts/helpers';

const clock = { now: () => Date.parse('2024-06-01T00:00:00Z') };

// regression: aws-sdk-s3-bun-browser-conditions
test('S3 commands preserve exact binary bytes and isolate harnesses', async () => {
  const first = createHarnessObjectStore(clock);
  const other = createHarnessObjectStore(clock);
  const bytes = new Uint8Array([0, 255, 13, 10]);
  await first.put('example.bin', bytes, 'application/octet-stream');
  expect(await readObjectBytes(first, 'example.bin')).toEqual(bytes);
  expect(await readObjectBytes(other, 'example.bin')).toBeNull();
  expect(await first.listKeys('')).toEqual(['example.bin']);
  await first.delete('example.bin');
  expect(await first.get('example.bin')).toBeNull();
});
