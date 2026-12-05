import { beforeEach, expect, test } from 'bun:test';

import { readBytes } from './helpers';
import type { ObjectStore } from './interface';

type CurrentStore = () => ObjectStore;

function registerAbsenceAndBulkDeleteTests(currentStore: CurrentStore): void {
  test('bulk delete removes only the named keys and tolerates absent keys', async () => {
    const store = currentStore();
    for (const key of ['bulk/a', 'bulk/b', 'bulk/keep'])
      await store.put(key, new Uint8Array([1]), 'text/plain');
    await store.deleteMany(['bulk/a', 'bulk/missing', 'bulk/b', 'bulk/a']);
    expect(await store.head('bulk/a')).toBe(false);
    expect(await store.head('bulk/b')).toBe(false);
    expect(await store.head('bulk/keep')).toBe(true);
    await store.deleteMany([]);
    await store.delete('bulk/keep');
  });

  test('get returns null for missing key', async () => {
    expect(await currentStore().get('missing')).toBeNull();
  });

  test('head returns false for missing key', async () => {
    expect(await currentStore().head('missing')).toBe(false);
  });
}

function registerWriteAndReadTests(currentStore: CurrentStore): void {
  test('put then get round-trips bytes and contentType', async () => {
    const store = currentStore();
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    await store.put('k', bytes, 'application/octet-stream');
    const result = await store.get('k');
    expect(result).not.toBeNull();
    if (result === null) return;
    expect(result.contentType).toBe('application/octet-stream');
    expect(result.size).toBe(5);
    expect(Array.from(await readBytes(result.body))).toEqual([1, 2, 3, 4, 5]);
  });

  test('head returns true after put', async () => {
    const store = currentStore();
    await store.put('k', new Uint8Array([1]), 'text/plain');
    expect(await store.head('k')).toBe(true);
  });

  test('put is idempotent and overwrites', async () => {
    const store = currentStore();
    await store.put('k', new Uint8Array([1]), 'text/plain');
    await store.put('k', new Uint8Array([9, 9]), 'application/json');
    const result = await store.get('k');
    expect(result).not.toBeNull();
    if (result === null) return;
    expect(result.contentType).toBe('application/json');
    expect(Array.from(await readBytes(result.body))).toEqual([9, 9]);
  });

  test('delete removes the key', async () => {
    const store = currentStore();
    await store.put('k', new Uint8Array([1]), 'text/plain');
    await store.delete('k');
    expect(await store.head('k')).toBe(false);
    expect(await store.get('k')).toBeNull();
  });

  test('delete on missing key is a no-op', async () => {
    await expect(currentStore().delete('missing')).resolves.toBeUndefined();
  });
}

function registerListingTests(currentStore: CurrentStore): void {
  test('listKeys returns sorted keys and respects prefix', async () => {
    const store = currentStore();
    await store.put('b', new Uint8Array([1]), 'text/plain');
    await store.put('a/x', new Uint8Array([2]), 'text/plain');
    await store.put('a/y', new Uint8Array([3]), 'text/plain');
    expect([...(await store.listKeys())]).toEqual(['a/x', 'a/y', 'b']);
    expect([...(await store.listKeys('a/'))]).toEqual(['a/x', 'a/y']);
  });
}

export function runObjectStoreContractTests(
  factory: () => ObjectStore | Promise<ObjectStore>
): void {
  let store: ObjectStore | undefined;

  beforeEach(async () => {
    store = await Promise.resolve(factory());
  });

  const currentStore: CurrentStore = () => {
    if (store === undefined) {
      throw new Error('object store under contract test is missing');
    }
    return store;
  };

  registerAbsenceAndBulkDeleteTests(currentStore);
  registerWriteAndReadTests(currentStore);
  registerListingTests(currentStore);
}
