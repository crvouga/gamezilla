import type { SecureStorage } from './interface';

type Listener = () => void;

export class SecureStorageStore {
  private readonly values = new Map<string, string | null>();
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly hydrated = new Set<string>();
  private readonly hydrating = new Map<string, Promise<string | null>>();
  private readonly epochs = new Map<string, number>();
  private epochClock = 0;

  constructor(readonly storage: SecureStorage) {
    storage.subscribe?.((key) => {
      this.follow(key);
    });
  }

  private follow(key: string): void {
    const reading = this.hydrating.get(key);
    if (!this.hydrated.has(key) && reading === undefined) return;
    void (reading ?? Promise.resolve(null))
      .catch(() => null)
      .then(() => this.storage.getItem(key))
      .then((value) => {
        if (value !== this.getValue(key)) this.setValue(key, value);
      })
      .catch(() => undefined);
  }

  getValue(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  peekValue(key: string): string | null {
    if (this.hydrated.has(key)) return this.values.get(key) ?? null;
    return this.values.get(key) ?? this.storage.peekItem?.(key) ?? null;
  }

  isHydrated(key: string): boolean {
    return this.hydrated.has(key);
  }

  getEpoch(key: string): number {
    return this.epochs.get(key) ?? 0;
  }

  subscribe(key: string, listener: Listener): () => void {
    let set = this.listeners.get(key);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  setValue(key: string, value: string | null): void {
    this.values.set(key, value);
    this.hydrated.add(key);
    this.epochs.set(key, ++this.epochClock);
    const set = this.listeners.get(key);
    if (set === undefined) return;
    for (const l of set) l();
  }

  async hydrate(key: string): Promise<string | null> {
    if (this.hydrated.has(key)) {
      return this.values.get(key) ?? null;
    }
    const inflight = this.hydrating.get(key);
    if (inflight !== undefined) {
      return inflight;
    }
    const promise = this.storage
      .getItem(key)
      .then((value) => {
        if (this.hydrated.has(key)) {
          return this.values.get(key) ?? null;
        }
        this.setValue(key, value);
        return value;
      })
      .finally(() => {
        this.hydrating.delete(key);
      });
    this.hydrating.set(key, promise);
    return promise;
  }

  async write(key: string, value: string | null): Promise<void> {
    this.setValue(key, value);
    if (value === null) {
      await this.storage.deleteItem(key);
    } else {
      await this.storage.setItem(key, value);
    }
  }
}

export function createSecureStorageStore(
  storage: SecureStorage
): SecureStorageStore {
  return new SecureStorageStore(storage);
}

export async function writeSecureStorageItem(
  store: SecureStorageStore,
  key: string,
  value: string | null
): Promise<void> {
  await store.write(key, value);
}
