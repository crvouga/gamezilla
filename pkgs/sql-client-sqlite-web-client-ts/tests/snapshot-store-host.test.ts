import { expect, test } from 'bun:test';
import {
  connectSnapshotStore,
  localSnapshotStore,
  messagePortSnapshotStore,
  serveSnapshotMessage,
  serveSnapshotPort,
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

test('the worker decodes a base64 snapshot reply', async () => {
  const { client, server } = pipe();
  server.setHandler((data) => {
    if (typeof data !== 'object' || data === null) return;
    if (!('id' in data) || !('op' in data)) return;
    const id = data.id;
    const op = data.op;
    if (typeof id !== 'number' || op !== 'read') return;
    server.postMessage({ id, ok: true, base64: btoa('ABC') });
  });
  const store = connectSnapshotStore(client);
  expect(await store.read('user')).toEqual(new Uint8Array([65, 66, 67]));
});

function installMemoryStorage(): void {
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
}

test('a local snapshot round-trips as text for the worker', async () => {
  installMemoryStorage();
  const name = 'worker-local-round-trip';
  const key = `sqlite-snapshot:${name}`;
  localStorage.removeItem(key);
  const channel = new MessageChannel();
  serveSnapshotPort(channel.port1);
  const store = messagePortSnapshotStore(channel.port2);
  const bytes = new Uint8Array([0, 255, 4, 5, 6]);
  try {
    await store.write(name, bytes);
    const saved = localStorage.getItem(key);
    expect(saved).toBe(btoa('\u0000\u00ff\u0004\u0005\u0006'));
    expect(await store.read(name)).toEqual(bytes);
  } finally {
    localStorage.removeItem(key);
    localStorage.removeItem(`sqlite-snapshot-idb:${name}`);
    channel.port1.close();
    channel.port2.close();
  }
});
