import { ObjectStoreWithPrefix } from './impl-with-prefix';
import type { ObjectStore, StoredObject } from './interface';

type Entry = {
  readonly bytes: Uint8Array;
  readonly contentType: string;
};

export type ObjectStoreImplInMemoryOptions = {
  readonly onFault?: () => Error | null | undefined;
};

export class ObjectStoreImplInMemory implements ObjectStore {
  private readonly store = new Map<string, Entry>();
  private fault: (() => Error | null | undefined) | null;
  private armedFault: Error | null = null;

  constructor(options?: ObjectStoreImplInMemoryOptions) {
    this.fault = options?.onFault ?? null;
  }

  armFault(error: Error): void {
    this.armedFault = error;
  }

  private maybeThrow(): void {
    if (this.armedFault !== null) {
      const err = this.armedFault;
      this.armedFault = null;
      throw err;
    }
    if (this.fault !== null) {
      const err = this.fault();
      if (err != null) throw err;
    }
  }

  async get(key: string): Promise<StoredObject | null> {
    this.maybeThrow();
    const entry = this.store.get(key);
    if (entry === undefined) return null;
    const bytesCopy = new Uint8Array(entry.bytes);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytesCopy);
        controller.close();
      },
    });
    return {
      body: stream,
      contentType: entry.contentType,
      size: entry.bytes.byteLength,
    };
  }

  async put(
    key: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<void> {
    this.maybeThrow();
    this.store.set(key, { bytes: new Uint8Array(bytes), contentType });
  }

  async head(key: string): Promise<boolean> {
    this.maybeThrow();
    return this.store.has(key);
  }

  async delete(key: string): Promise<void> {
    this.maybeThrow();
    this.store.delete(key);
  }

  async deleteMany(keys: readonly string[]): Promise<void> {
    for (const key of keys) await this.delete(key);
  }

  async getUri(key: string): Promise<string | null> {
    this.maybeThrow();
    const entry = this.store.get(key);
    if (entry === undefined) return null;
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function')
      return null;
    if (typeof Blob === 'undefined') return null;
    const ab = new ArrayBuffer(entry.bytes.byteLength);
    new Uint8Array(ab).set(entry.bytes);
    const blob = new Blob([ab], { type: entry.contentType });
    return URL.createObjectURL(blob);
  }

  async listKeys(prefix = ''): Promise<readonly string[]> {
    this.maybeThrow();
    const keys = [...this.store.keys()].filter(
      (k) => prefix.length === 0 || k.startsWith(prefix)
    );
    return keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  withPrefix(prefix: string): ObjectStore {
    return new ObjectStoreWithPrefix(this, prefix);
  }
}
