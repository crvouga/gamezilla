export type AuthClientStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): unknown;
  removeItem?(key: string): unknown;
  getItemAsync?(key: string): Promise<string | null>;
  setItemAsync?(key: string, value: string): Promise<unknown>;
  deleteItemAsync?(key: string): Promise<unknown>;
};

export function createInMemoryAuthClientStorage(): AuthClientStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

export type BearerTokenStore = {
  peek(): string | null;
  read(): Promise<string | null>;
  write(token: string): Promise<void>;
  clear(): Promise<void>;
  clearSync(): void;
  setSuppressCapture(suppress: boolean): void;
  captureFromResponse(response: Response): void;
  pendingRevocations(): Promise<readonly string[]>;
  holdRevocation(token: string): Promise<void>;
  releaseRevocation(token: string): Promise<void>;
};

function trimToken(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// Persistence is best-effort: a failed storage call must not take the auth
// client down, but it is recorded so a lost token is visible when debugging.
function recordStorageFailure(operation: string, error: unknown): void {
  console.warn(`auth bearer store: ${operation} failed`, error);
}

type InjectedPersistence = {
  peekSync(): string | null;
  read(): Promise<string | null>;
  write(token: string | null): Promise<void>;
  removeSync(): void;
};

async function writeToStorage(
  storage: AuthClientStorage,
  key: string,
  token: string | null
): Promise<void> {
  if (token === null) {
    if (storage.deleteItemAsync !== undefined) {
      await storage.deleteItemAsync(key);
    } else {
      storage.removeItem?.(key);
    }
    return;
  }
  if (storage.setItemAsync !== undefined) {
    await storage.setItemAsync(key, token);
  } else {
    storage.setItem(key, token);
  }
}

function createInjectedPersistence(
  storage: AuthClientStorage,
  key: string
): InjectedPersistence {
  return {
    peekSync() {
      try {
        return trimToken(storage.getItem(key));
      } catch {
        return null;
      }
    },
    async read() {
      try {
        if (storage.getItemAsync !== undefined) {
          return trimToken(await storage.getItemAsync(key));
        }
        return trimToken(storage.getItem(key));
      } catch {
        return null;
      }
    },
    async write(token) {
      try {
        await writeToStorage(storage, key, token);
      } catch (error) {
        recordStorageFailure('write', error);
      }
    },
    removeSync() {
      try {
        storage.removeItem?.(key);
      } catch (error) {
        recordStorageFailure('remove', error);
      }
    },
  };
}

function parseRevocations(raw: string | null): readonly string[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (token): token is string =>
            typeof token === 'string' && token.length > 0
        )
      : [];
  } catch {
    return [];
  }
}

function createRevocationQueue(storage: AuthClientStorage, key: string) {
  const persistence = createInjectedPersistence(storage, key);
  let pending: readonly string[] | undefined;
  const load = async (): Promise<readonly string[]> => {
    pending ??= parseRevocations(await persistence.read());
    return pending;
  };
  const save = async (next: readonly string[]): Promise<void> => {
    pending = next;
    await persistence.write(next.length === 0 ? null : JSON.stringify(next));
  };
  return {
    pendingRevocations: load,
    async holdRevocation(token: string): Promise<void> {
      const trimmed = trimToken(token);
      if (trimmed === null) return;
      const current = await load();
      if (!current.includes(trimmed)) await save([...current, trimmed]);
    },
    async releaseRevocation(token: string): Promise<void> {
      const current = await load();
      if (current.includes(token))
        await save(current.filter((held) => held !== token));
    },
  };
}

function createTokenMemory(persistence: InjectedPersistence) {
  let memoryToken: string | null | undefined;
  let explicitlyCleared = false;

  function peek(): string | null {
    if (explicitlyCleared) return null;
    if (memoryToken !== undefined) return memoryToken;
    const fromDisk = persistence.peekSync();
    memoryToken = fromDisk;
    return fromDisk;
  }

  async function read(): Promise<string | null> {
    if (explicitlyCleared) return null;
    if (memoryToken !== undefined) return memoryToken;
    const stored = await persistence.read();
    if (explicitlyCleared) return null;
    memoryToken = stored;
    return stored;
  }

  async function write(token: string): Promise<void> {
    const trimmed = trimToken(token);
    explicitlyCleared = false;
    memoryToken = trimmed;
    await persistence.write(trimmed);
  }

  function clearSync(): void {
    explicitlyCleared = true;
    memoryToken = null;
    persistence.removeSync();
  }

  async function clear(): Promise<void> {
    clearSync();
    await persistence.write(null);
  }

  function adopt(token: string): void {
    explicitlyCleared = false;
    memoryToken = token;
    void persistence.write(token);
  }

  return { peek, read, write, clear, clearSync, adopt };
}

export function createBearerTokenStore(options: {
  readonly storage?: AuthClientStorage;
  readonly storageKey: string;
}): BearerTokenStore {
  const storage = options.storage ?? createInMemoryAuthClientStorage();
  const memory = createTokenMemory(
    createInjectedPersistence(storage, options.storageKey)
  );
  const revocations = createRevocationQueue(
    storage,
    `${options.storageKey}.revocations`
  );
  let suppressCapture = false;

  function captureFromResponse(response: Response): void {
    if (suppressCapture) return;
    const token = response.headers.get('set-auth-token')?.trim() ?? '';
    if (token.length === 0) return;
    memory.adopt(token);
  }

  return {
    peek: memory.peek,
    read: memory.read,
    write: memory.write,
    clear: memory.clear,
    clearSync: memory.clearSync,
    setSuppressCapture(suppress: boolean): void {
      suppressCapture = suppress;
    },
    captureFromResponse,
    ...revocations,
  };
}
