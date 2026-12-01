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

export function createBoundedCache<K, V>(
  capacity: number,
  onEvict?: (key: K, value: V) => void
): BoundedCache<K, V> {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError(
      `createBoundedCache: capacity must be a positive integer, got ${capacity}`
    );
  }
  const entries = new Map<K, V>();
  const evictOldest = (): void => {
    const oldest = entries.keys().next();
    if (oldest.done === true) return;
    const value = entries.get(oldest.value) as V;
    entries.delete(oldest.value);
    onEvict?.(oldest.value, value);
  };
  return {
    get: (key) => {
      if (!entries.has(key)) return undefined;
      const value = entries.get(key) as V;
      entries.delete(key);
      entries.set(key, value);
      return value;
    },
    peek: (key) => entries.get(key),
    set: (key, value) => {
      entries.delete(key);
      entries.set(key, value);
      while (entries.size > capacity) evictOldest();
    },
    delete: (key) => entries.delete(key),
    has: (key) => entries.has(key),
    clear: () => entries.clear(),
    size: () => entries.size,
    keys: () => [...entries.keys()],
  };
}
