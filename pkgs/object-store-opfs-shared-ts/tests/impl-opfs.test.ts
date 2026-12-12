import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createOpfsObjectStore } from '@pkgs/object-store-opfs-shared-ts/impl-opfs';
import { createMemoryOpfsRoot } from '@pkgs/object-store-opfs-shared-ts/memory-opfs';
import { readBytes } from '@pkgs/object-store-root-shared-ts/helpers';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { runObjectStoreContractTests } from '@pkgs/object-store-root-shared-ts/object-store-contract';

describe('ObjectStore — ObjectStoreImplOpfs (port suite)', () => {
  runObjectStoreContractTests(() =>
    createOpfsObjectStore({
      baseDir: 'opfs-test',
      getRoot: () => Promise.resolve(createMemoryOpfsRoot()),
    })
  );
});

describe('ObjectStoreImplOpfs', () => {
  test('nested keys live in nested directories under baseDir', async () => {
    const root = createMemoryOpfsRoot();
    const store = createOpfsObjectStore({
      baseDir: 'snapshots',
      getRoot: () => Promise.resolve(root),
    });
    await store.put(
      'a/b/c.json',
      new TextEncoder().encode('{}'),
      'application/json'
    );

    const base = await root.getDirectoryHandle('snapshots');
    const a = await base.getDirectoryHandle('a');
    const b = await a.getDirectoryHandle('b');
    const names: string[] = [];
    for await (const name of b.keys()) names.push(name);
    expect(names.sort()).toEqual(['c.json.bin', 'c.json.meta']);

    const stored = await store.get('a/b/c.json');
    expect(stored?.contentType).toBe('application/json');
    expect(
      new TextDecoder().decode(await readBytes(present(stored, 'stored').body))
    ).toBe('{}');
    expect([...(await store.listKeys('a/'))]).toEqual(['a/b/c.json']);
  });

  test('two stores with different baseDir do not see each other', async () => {
    const root = createMemoryOpfsRoot();
    const getRoot = () => Promise.resolve(root);
    const one = createOpfsObjectStore({ baseDir: 'one', getRoot });
    const two = createOpfsObjectStore({ baseDir: 'two', getRoot });
    await one.put('k', new Uint8Array([1]), 'text/plain');
    expect(await two.head('k')).toBe(false);
    expect([...(await two.listKeys())]).toEqual([]);
  });

  test('rejects multi-segment baseDir', () => {
    expect(() =>
      createOpfsObjectStore({
        baseDir: 'a/b',
        getRoot: () => Promise.resolve(createMemoryOpfsRoot()),
      })
    ).toThrow('single path segment');
  });

  test('missing .meta sidecar falls back to octet-stream', async () => {
    const root = createMemoryOpfsRoot();
    const store = createOpfsObjectStore({
      baseDir: 'x',
      getRoot: () => Promise.resolve(root),
    });
    await store.put('k', new Uint8Array([7]), 'text/plain');
    const base = await root.getDirectoryHandle('x');
    await base.removeEntry('k.meta');
    const stored = await store.get('k');
    expect(stored?.contentType).toBe('application/octet-stream');
    expect(stored?.size).toBe(1);
  });
});

async function storeWithWatchedTtsDir(): Promise<{
  readonly store: ObjectStore;
  readonly ttsScans: () => number;
}> {
  const root = createMemoryOpfsRoot();
  const seed = createOpfsObjectStore({
    baseDir: 'app',
    getRoot: () => Promise.resolve(root),
  });
  const bytes = new Uint8Array([1]);
  await seed.put('observability/outbox/1.json', bytes, 'application/json');
  await seed.put('observability/outbox/2.json', bytes, 'application/json');
  await seed.put('observability/other.json', bytes, 'application/json');
  await seed.put('tts/voice/clip.mp3', bytes, 'audio/mpeg');

  const base = await root.getDirectoryHandle('app');
  const tts = await base.getDirectoryHandle('tts');
  const originalKeys = tts.keys.bind(tts);
  let scans = 0;
  tts.keys = () => {
    scans++;
    return originalKeys();
  };
  const realGet = base.getDirectoryHandle.bind(base);
  base.getDirectoryHandle = (name, options) =>
    name === 'tts' ? Promise.resolve(tts) : realGet(name, options);
  const store = createOpfsObjectStore({
    baseDir: 'app',
    getRoot: () =>
      Promise.resolve({
        ...root,
        getDirectoryHandle: () => Promise.resolve(base),
      }),
  });
  return { store, ttsScans: () => scans };
}

describe('ObjectStoreImplOpfs listKeys', () => {
  test('a prefix walks only its own subtree', async () => {
    const { store, ttsScans } = await storeWithWatchedTtsDir();
    expect([...(await store.listKeys('observability/outbox/'))]).toEqual([
      'observability/outbox/1.json',
      'observability/outbox/2.json',
    ]);
    expect([...(await store.listKeys('observability/o'))]).toEqual([
      'observability/other.json',
      'observability/outbox/1.json',
      'observability/outbox/2.json',
    ]);
    expect(ttsScans()).toBe(0);
  });

  test('a missing or malformed prefix lists nothing', async () => {
    const { store, ttsScans } = await storeWithWatchedTtsDir();
    expect([...(await store.listKeys('missing/dir/'))]).toEqual([]);
    expect([...(await store.listKeys('a//b'))]).toEqual([]);
    expect(ttsScans()).toBe(0);
  });

  test('no prefix still walks the whole store', async () => {
    const { store, ttsScans } = await storeWithWatchedTtsDir();
    expect(await store.listKeys()).toContain('tts/voice/clip.mp3');
    expect(ttsScans()).toBe(1);
  });
});
