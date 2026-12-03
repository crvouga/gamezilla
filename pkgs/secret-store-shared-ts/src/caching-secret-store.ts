import type { SecretString } from '@pkgs/secret-string-shared-ts/secret-string';
import type {
  SecretStore,
  SecretStoreGetInit,
  SecretStoreSetInit,
} from './interface';
import { SecretMissingError } from './secret-missing-error';
import { wrapSecret, wrapSecretOptional } from './wrap-secret';

export type CachingSecretStoreOptions = {
  ttlMs: number;
  now: () => number;
};

type CacheEntry = { value: string | null; expiresAt: number };

type PendingBatch = {
  readonly names: Set<string>;
  readonly promise: Promise<Record<string, string | null>>;
  readonly signal: AbortSignal | undefined;
};

export class CachingSecretStore implements SecretStore {
  private readonly inner: SecretStore;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<string | null>>();
  private currentBatch: PendingBatch | null = null;

  constructor(inner: SecretStore, options: CachingSecretStoreOptions) {
    this.inner = inner;
    this.ttlMs = options.ttlMs;
    this.now = options.now;
  }

  clearCacheForTests(): void {
    this.cache.clear();
  }

  private peek(name: string): string | null | undefined {
    const e = this.cache.get(name);
    if (e === undefined) {
      return undefined;
    }
    if (e.expiresAt <= this.now()) {
      this.cache.delete(name);
      return undefined;
    }
    return e.value;
  }

  private put(name: string, value: string | null): void {
    this.cache.set(name, { value, expiresAt: this.now() + this.ttlMs });
  }

  private getOrStartBatch(signal: AbortSignal | undefined): PendingBatch {
    if (this.currentBatch !== null) {
      return this.currentBatch;
    }
    let resolveBatch: (v: Record<string, string | null>) => void = () => {};
    let rejectBatch: (e: unknown) => void = () => {};
    const promise = new Promise<Record<string, string | null>>((res, rej) => {
      resolveBatch = res;
      rejectBatch = rej;
    });
    const batch: PendingBatch = { names: new Set(), promise, signal };
    this.currentBatch = batch;
    queueMicrotask(() => {
      if (this.currentBatch === batch) {
        this.currentBatch = null;
      }
      const init: SecretStoreGetInit | undefined =
        signal !== undefined ? { signal } : undefined;
      const names = [...batch.names];
      this.inner.getOptionalMany(names, init).then((wrapped) => {
        const unwrapped: Record<string, string | null> = {};
        for (const n of names) {
          const v = wrapped[n] ?? null;
          unwrapped[n] = v === null ? null : v.readSecretValue();
        }
        resolveBatch(unwrapped);
      }, rejectBatch);
    });
    return batch;
  }

  private fetchCoalesced(
    name: string,
    init?: SecretStoreGetInit
  ): Promise<string | null> {
    const existing = this.inflight.get(name);
    if (existing !== undefined) {
      return existing;
    }
    const batch = this.getOrStartBatch(init?.signal);
    batch.names.add(name);
    const inflight = batch.promise.then(
      (result) => {
        this.inflight.delete(name);
        const value = result[name] ?? null;
        this.put(name, value);
        return value;
      },
      (err) => {
        this.inflight.delete(name);
        throw err;
      }
    );
    this.inflight.set(name, inflight);
    return inflight;
  }

  async getRequired(
    name: string,
    init?: SecretStoreGetInit
  ): Promise<SecretString> {
    if (init?.force !== true) {
      const p = this.peek(name);
      if (p !== null && p !== undefined) {
        return wrapSecret(name, p);
      }
      if (p === null) {
        this.cache.delete(name);
      }
    } else {
      this.cache.delete(name);
    }
    const value = await this.fetchCoalesced(name, init);
    if (value === null) {
      throw new SecretMissingError(name);
    }
    return wrapSecret(name, value);
  }

  async getOptional(
    name: string,
    init?: SecretStoreGetInit
  ): Promise<SecretString | null> {
    if (init?.force !== true) {
      const p = this.peek(name);
      if (p !== undefined) {
        return wrapSecretOptional(name, p);
      }
    } else {
      this.cache.delete(name);
    }
    const value = await this.fetchCoalesced(name, init);
    return wrapSecretOptional(name, value);
  }

  async getRequiredMany(
    names: readonly string[],
    init?: SecretStoreGetInit
  ): Promise<Record<string, SecretString>> {
    if (names.length === 0) {
      return {};
    }
    const out: Record<string, SecretString> = {};
    await Promise.all(
      names.map(async (name) => {
        out[name] = await this.getRequired(name, init);
      })
    );
    return out;
  }

  async getOptionalMany(
    names: readonly string[],
    init?: SecretStoreGetInit
  ): Promise<Record<string, SecretString | null>> {
    if (names.length === 0) {
      return {};
    }
    const out: Record<string, SecretString | null> = {};
    await Promise.all(
      names.map(async (name) => {
        out[name] = await this.getOptional(name, init);
      })
    );
    return out;
  }

  async setSecret(
    name: string,
    value: string,
    init?: SecretStoreSetInit
  ): Promise<void> {
    await this.inner.setSecret(name, value, init);
    this.cache.delete(name);
  }
}

export function createCachingSecretStore(
  inner: SecretStore,
  options: CachingSecretStoreOptions
): SecretStore {
  return new CachingSecretStore(inner, options);
}
