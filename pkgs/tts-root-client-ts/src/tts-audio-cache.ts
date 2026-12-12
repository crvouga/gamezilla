import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

export type TtsAudioCacheLimits = {
  readonly maxEntries: number;
  readonly maxBytes: number;
};

export const TTS_AUDIO_CACHE_LIMITS: TtsAudioCacheLimits = {
  maxEntries: 200,
  maxBytes: 24 * 1024 * 1024,
};

export const TTS_AUDIO_INDEX_KEY = 'index.json';
const MAX_INDEX_WRITES = 64;

type IndexEntry = readonly [key: string, bytes: number];

function isIndexEntry(value: unknown): value is IndexEntry {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'string' &&
    typeof value[1] === 'number' &&
    Number.isSafeInteger(value[1]) &&
    value[1] > 0
  );
}

function parseIndex(text: string): readonly IndexEntry[] | null {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) && value.every(isIndexEntry) ? value : null;
  } catch {
    return null;
  }
}

export class TtsAudioCache {
  private readonly entries = new Map<string, number>();
  private readonly writing = new Set<string>();
  private totalBytes = 0;
  private loaded: Promise<void> | undefined;
  private persisting: Promise<void> | undefined;
  private sweeping: Promise<void> | undefined;
  private dirty = false;

  constructor(
    readonly store: ObjectStore,
    private readonly limits: TtsAudioCacheLimits = TTS_AUDIO_CACHE_LIMITS
  ) {}

  async contains(key: string): Promise<boolean> {
    await this.load();
    const stored = await this.store.get(key);
    const size = this.entries.get(key);
    if (stored) await stored.body.cancel();
    if (
      !stored ||
      stored.size <= 0 ||
      (size !== undefined && stored.size !== size)
    ) {
      this.forget(key);
      if (stored) await this.store.delete(key);
      return false;
    }
    this.remember(key, stored.size);
    this.evict();
    return true;
  }

  async write(key: string, bytes: Uint8Array, contentType: string) {
    await this.load();
    this.writing.add(key);
    try {
      await this.store.put(key, bytes, contentType);
    } finally {
      this.writing.delete(key);
    }
    this.remember(key, bytes.byteLength);
    this.evict();
  }

  forget(key: string): void {
    const bytes = this.entries.get(key);
    if (bytes === undefined) return;
    this.entries.delete(key);
    this.totalBytes -= bytes;
    this.persist();
  }

  async settled(): Promise<void> {
    await this.loaded;
    await this.sweeping;
    for (let turn = 0; turn < MAX_INDEX_WRITES; turn++) {
      if (this.persisting === undefined) return;
      await this.persisting;
    }
  }

  keys(): readonly string[] {
    return [...this.entries.keys()];
  }

  private load(): Promise<void> {
    this.loaded ??= this.readIndex().then((indexed) => {
      this.sweeping = this.sweep(indexed).catch(() => undefined);
    });
    return this.loaded;
  }

  private async readIndex(): Promise<boolean> {
    const stored = await this.store.get(TTS_AUDIO_INDEX_KEY).catch(() => null);
    if (stored === null) return false;
    const text = await new Response(stored.body).text();
    const index = parseIndex(text);
    if (!index) return false;
    for (const [key, bytes] of index) this.place(key, bytes);
    this.evict();
    return true;
  }

  private async sweep(indexed: boolean): Promise<void> {
    const keys = await this.store.listKeys();
    const strays = keys.filter(
      (key) =>
        key !== TTS_AUDIO_INDEX_KEY &&
        !this.entries.has(key) &&
        !this.writing.has(key)
    );
    // A crash can leave a complete recording ahead of its index write.
    for (const key of strays) {
      if (indexed && !/^[0-9a-f]{32}$/.test(key)) await this.store.delete(key);
      else await this.adopt(key);
    }
    this.evict();
  }

  private async adopt(key: string): Promise<boolean> {
    const stored = await this.store.get(key);
    if (stored === null) return false;
    await stored.body.cancel();
    if (!this.entries.has(key)) this.remember(key, stored.size);
    return true;
  }

  private remember(key: string, bytes: number): void {
    this.place(key, bytes);
    this.persist();
  }

  private place(key: string, bytes: number): void {
    this.totalBytes -= this.entries.get(key) ?? 0;
    this.entries.delete(key);
    this.entries.set(key, bytes);
    this.totalBytes += bytes;
  }

  private overLimit(): boolean {
    return (
      this.entries.size > this.limits.maxEntries ||
      (this.totalBytes > this.limits.maxBytes && this.entries.size > 1)
    );
  }

  private evict(): number {
    const evicted: string[] = [];
    for (const [key, bytes] of this.entries) {
      if (!this.overLimit()) break;
      this.entries.delete(key);
      this.totalBytes -= bytes;
      evicted.push(key);
    }
    if (evicted.length === 0) return 0;
    this.persist();
    void this.store.deleteMany(evicted).catch(() => undefined);
    return evicted.length;
  }

  private persist(): void {
    this.dirty = true;
    this.persisting ??= this.writeIndex();
  }

  private async writeIndex(): Promise<void> {
    await Promise.resolve();
    for (let writes = 0; this.dirty && writes < MAX_INDEX_WRITES; writes++) {
      this.dirty = false;
      const text = JSON.stringify([...this.entries]);
      await this.store
        .put(
          TTS_AUDIO_INDEX_KEY,
          new TextEncoder().encode(text),
          'application/json'
        )
        .catch(() => undefined);
    }
    this.persisting = undefined;
  }
}
