// Process-wide harness state, held in objects that a module creates once and
// that every reader reaches through a method, never through a module binding.

export type Slot<T> = {
  get(): T | null;
  set(value: T | null): void;
};

export function createSlot<T>(): Slot<T> {
  let current: T | null = null;
  return {
    get: () => current,
    set: (value) => {
      current = value;
    },
  };
}

export type Counter = {
  next(): number;
};

export function createCounter(): Counter {
  let last = 0;
  return {
    next: () => {
      last += 1;
      return last;
    },
  };
}

export function lazyOnce<T>(make: () => T): () => T {
  let made: { readonly value: T } | null = null;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}
