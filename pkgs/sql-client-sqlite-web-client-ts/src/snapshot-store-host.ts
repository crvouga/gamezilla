// @io-wall-ok storage

const DATABASE = 'sqlite-snapshot';
const STORE = 'bytes';
const server: {
  store: ByteStore | undefined;
  idb: ByteStore | undefined;
} = { store: undefined, idb: undefined };

type ByteStore = {
  read: (name: string) => Promise<Uint8Array | undefined>;
  write: (name: string, bytes: Uint8Array) => Promise<void>;
  remove: (name: string) => Promise<void>;
};

type SnapshotOp = 'read' | 'write' | 'remove';

type SnapshotRequest = {
  readonly id: number;
  readonly op: SnapshotOp;
  readonly name: string;
  readonly bytes: Uint8Array | null;
};

type SnapshotReply =
  | {
      readonly id: number;
      readonly ok: true;
      readonly bytes: Uint8Array | null;
    }
  | { readonly id: number; readonly ok: false; readonly message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isOp(value: unknown): value is SnapshotOp {
  return value === 'read' || value === 'write' || value === 'remove';
}

function payloadBytes(value: unknown): Uint8Array | null | undefined {
  if (value === undefined || value === null) return null;
  if (value instanceof Uint8Array) return value;
  return undefined;
}

function parseRequest(value: unknown): SnapshotRequest | undefined {
  if (!isRecord(value)) return undefined;
  const id = value['id'];
  const op = value['op'];
  const name = value['name'];
  const bytes = payloadBytes(value['bytes']);
  if (typeof id !== 'number' || !isOp(op)) return undefined;
  if (typeof name !== 'string' || bytes === undefined) return undefined;
  return { id, op, name, bytes };
}

function parseReply(value: unknown): SnapshotReply | undefined {
  if (!isRecord(value)) return undefined;
  const id = value['id'];
  const ok = value['ok'];
  if (typeof id !== 'number') return undefined;
  if (ok === true) {
    const bytes = payloadBytes(value['bytes']);
    if (bytes === undefined) return undefined;
    return { id, ok: true, bytes };
  }
  const message = value['message'];
  if (ok !== false || typeof message !== 'string') return undefined;
  return { id, ok: false, message };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'snapshot request failed';
}

async function runRequest(
  store: ByteStore,
  request: SnapshotRequest
): Promise<Uint8Array | null> {
  if (request.op === 'read') {
    const found = await store.read(request.name);
    return found ?? null;
  }
  if (request.op === 'remove') {
    await store.remove(request.name);
    return null;
  }
  if (request.bytes === null) {
    throw new Error('snapshot write is missing bytes');
  }
  await store.write(request.name, request.bytes);
  return null;
}

export async function serveSnapshotMessage(
  store: ByteStore,
  message: unknown
): Promise<SnapshotReply | undefined> {
  const request = parseRequest(message);
  if (request === undefined) return undefined;
  try {
    return {
      id: request.id,
      ok: true,
      bytes: await runRequest(store, request),
    };
  } catch (error) {
    return { id: request.id, ok: false, message: errorText(error) };
  }
}

function rejected(request: { readonly error: DOMException | null }): Error {
  return request.error ?? new Error('snapshot request failed');
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = (event) => {
      event.preventDefault();
      reject(rejected(request));
    };
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Durable SQLite requires IndexedDB'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = (event) => {
      event.preventDefault();
      reject(rejected(request));
    };
    request.onblocked = () => {
      reject(new Error('snapshot database is blocked'));
    };
  });
}

function bytesOf(value: unknown): Uint8Array | undefined {
  if (value === undefined) return undefined;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new Error('snapshot record is not bytes');
}

function transact<T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const tx = database.transaction(STORE, mode);
  return requestResult(run(tx.objectStore(STORE)));
}

function indexedStore(database: Promise<IDBDatabase>): ByteStore {
  return {
    read: async (name) =>
      bytesOf(
        await transact(await database, 'readonly', (store) => store.get(name))
      ),
    write: async (name, bytes) => {
      const copy = new Uint8Array(bytes);
      await transact(await database, 'readwrite', (store) =>
        store.put(copy, name)
      );
    },
    remove: async (name) => {
      await transact(await database, 'readwrite', (store) =>
        store.delete(name)
      );
    },
  };
}

const LOCAL_PREFIX = 'sqlite-snapshot:';
const IDB_PREFIX = 'sqlite-snapshot-idb:';

type SyncStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

function encodeBytes(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (const byte of bytes) parts.push(String.fromCharCode(byte));
  return btoa(parts.join(''));
}

function decodeBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  let index = 0;
  for (const char of binary) {
    bytes[index] = char.charCodeAt(0);
    index += 1;
  }
  return bytes;
}

function idbStore(): ByteStore {
  const existing = server.idb;
  if (existing !== undefined) return existing;
  const store = indexedStore(openDatabase());
  server.idb = store;
  return store;
}

function saveLocal(sync: SyncStorage, key: string, bytes: Uint8Array): boolean {
  try {
    sync.setItem(key, encodeBytes(bytes));
    return true;
  } catch (error) {
    return error === undefined;
  }
}

export function localSnapshotStore(
  sync: SyncStorage,
  durable: () => ByteStore
): ByteStore {
  const localKey = (name: string) => `${LOCAL_PREFIX}${name}`;
  const idbKey = (name: string) => `${IDB_PREFIX}${name}`;
  return {
    read: (name) => {
      const saved = sync.getItem(localKey(name));
      if (saved !== null) return Promise.resolve(decodeBytes(saved));
      if (sync.getItem(idbKey(name)) === null) {
        return Promise.resolve(undefined);
      }
      return durable().read(name);
    },
    write: async (name, bytes) => {
      const copy = new Uint8Array(bytes);
      if (saveLocal(sync, localKey(name), copy)) {
        sync.removeItem(idbKey(name));
        return;
      }
      sync.removeItem(localKey(name));
      sync.setItem(idbKey(name), '1');
      await durable().write(name, copy);
    },
    remove: async (name) => {
      const storedInIdb = sync.getItem(idbKey(name)) !== null;
      sync.removeItem(localKey(name));
      sync.removeItem(idbKey(name));
      if (storedInIdb) await durable().remove(name);
    },
  };
}

function browserStorage(): SyncStorage | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  return localStorage;
}

function sharedStore(): ByteStore {
  const existing = server.store;
  if (existing !== undefined) return existing;
  const sync = browserStorage();
  const store =
    sync === undefined ? idbStore() : localSnapshotStore(sync, idbStore);
  server.store = store;
  return store;
}

function postReply(port: MessagePort, reply: SnapshotReply | undefined): void {
  if (reply !== undefined) port.postMessage(reply);
}

export function serveSnapshotPort(port: MessagePort): void {
  const store = sharedStore();
  port.onmessage = (event: MessageEvent) => {
    void serveSnapshotMessage(store, event.data).then((reply) => {
      postReply(port, reply);
    });
  };
  port.start();
}

export function messagePortSnapshotStore(port: MessagePort): ByteStore {
  const store = connectSnapshotStore({
    postMessage: (message) => {
      port.postMessage(message);
    },
    setHandler: (handler) => {
      port.onmessage = (event: MessageEvent) => {
        handler(event.data);
      };
    },
  });
  port.start();
  return store;
}

function settleReply(
  reply: SnapshotReply,
  resolve: (bytes: Uint8Array | null) => void,
  reject: (error: Error) => void
): void {
  if (reply.ok) resolve(reply.bytes);
  else reject(new Error(reply.message));
}

type SnapshotPort = {
  postMessage: (message: unknown) => void;
  setHandler: (handler: (data: unknown) => void) => void;
};

export function connectSnapshotStore(port: SnapshotPort): ByteStore {
  const pending = new Map<number, (reply: SnapshotReply) => void>();
  let next = 1;
  port.setHandler((data) => {
    const reply = parseReply(data);
    if (reply === undefined) return;
    const settle = pending.get(reply.id);
    if (settle === undefined) return;
    pending.delete(reply.id);
    settle(reply);
  });
  const ask = (
    op: SnapshotOp,
    name: string,
    bytes: Uint8Array | null
  ): Promise<Uint8Array | null> => {
    const id = next;
    next += 1;
    return new Promise((resolve, reject) => {
      pending.set(id, (reply) => {
        settleReply(reply, resolve, reject);
      });
      port.postMessage({ id, op, name, bytes });
    });
  };
  return {
    read: async (name) => {
      const bytes = await ask('read', name, null);
      return bytes ?? undefined;
    },
    write: (name, bytes) =>
      ask('write', name, new Uint8Array(bytes)).then(() => undefined),
    remove: (name) => ask('remove', name, null).then(() => undefined),
  };
}
