import { expect, test } from 'bun:test';
import {
  connectSnapshotStore,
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
