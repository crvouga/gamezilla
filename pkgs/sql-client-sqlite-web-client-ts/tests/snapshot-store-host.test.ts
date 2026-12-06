import { expect, test } from 'bun:test';
import {
  connectSnapshotStore,
  localSnapshotStore,
  serveSnapshotMessage,
} from '@pkgs/sql-client-sqlite-web-client-ts/snapshot-store-host';

type Handler = (data: unknown) => void;

function mapStore() {
  const saved = new Map<string, Uint8Array>();
  return {
    read: (name: string) => {
      const found = saved.get(name);
      return Promise.resolve(found === undefined ? undefined : found.slice());
    },
    write: (name: string, bytes: Uint8Array) => {
      saved.set(name, bytes.slice());
      return Promise.resolve();
    },
    remove: (name: string) => {
      saved.delete(name);
      return Promise.resolve();
    },
  };
}

function pipe() {
  let clientHandler: Handler | undefined;
  let serverHandler: Handler | undefined;
  return {
    client: {
      postMessage: (message: unknown) => {
        serverHandler?.(message);
      },
      setHandler: (handler: Handler) => {
        clientHandler = handler;
      },
    },
    server: {
      postMessage: (message: unknown) => {
        clientHandler?.(message);
      },
      setHandler: (handler: Handler) => {
        serverHandler = handler;
      },
    },
  };
}

function memoryStorage() {
  const saved = new Map<string, string>();
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saved.set(key, value);
    },
    removeItem: (key: string) => {
      saved.delete(key);
    },
  };
}

test('a cold snapshot read does not touch IndexedDB', async () => {
  let reads = 0;
  const store = localSnapshotStore(memoryStorage(), () => ({
    read: () => {
      reads += 1;
      return Promise.resolve(undefined);
    },
    write: () => Promise.resolve(),
    remove: () => Promise.resolve(),
  }));
  expect(await store.read('user')).toBeUndefined();
  expect(reads).toBe(0);
  const bytes = new Uint8Array([4, 5, 6]);
  await store.write('user', bytes);
  expect(await store.read('user')).toEqual(bytes);
  expect(reads).toBe(0);
  await store.remove('user');
  expect(await store.read('user')).toBeUndefined();
});

test('the page store round-trips snapshot bytes', async () => {
  const { client, server } = pipe();
  const saved = mapStore();
  server.setHandler((data) => {
    void serveSnapshotMessage(saved, data).then((reply) => {
      if (reply !== undefined) server.postMessage(reply);
    });
  });
  const store = connectSnapshotStore(client);
  const bytes = new Uint8Array([1, 2, 3]);
  await store.write('user', bytes);
  expect(await store.read('user')).toEqual(bytes);
  await store.remove('user');
  expect(await store.read('user')).toBeUndefined();
});
