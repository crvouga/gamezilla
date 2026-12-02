export type BoundedCache<K, V> = {
  readonly get: (key: K) => V | undefined;
  readonly peek: (key: K) => V | undefined;
  readonly set: (key: K, value: V) => void;
  readonly delete: (key: K) => boolean;
  readonly has: (key: K) => boolean;
  readonly clear: () => void;
  readonly size: () => number;
  readonly keys: () => readonly K[];
};

type CacheEntry<V> = { readonly value: V };

export function createBoundedCache<K, V>(
  capacity: number,
  onEvict?: (key: K, value: V) => void
): BoundedCache<K, V> {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError(
      `createBoundedCache: capacity must be a positive integer, got ${capacity}`
    );
  }
  const entries = new Map<K, CacheEntry<V>>();
  const evictOldest = (): void => {
    const oldest = entries.entries().next();
    if (oldest.done === true) return;
    const [key, entry] = oldest.value;
    entries.delete(key);
    onEvict?.(key, entry.value);
  };
  return {
    get: (key) => {
      const entry = entries.get(key);
      if (entry === undefined) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    peek: (key) => entries.get(key)?.value,
    set: (key, value) => {
      entries.delete(key);
      entries.set(key, { value });
      if (entries.size > capacity) evictOldest();
    },
    delete: (key) => entries.delete(key),
    has: (key) => entries.has(key),
    clear: () => entries.clear(),
    size: () => entries.size,
    keys: () => [...entries.keys()],
  };
}
