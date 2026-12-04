import { fingerprint } from './fingerprint';

type MemoEntry = {
  readonly producer: object;
  readonly value: unknown;
};

type MemoFrame = {
  readonly cache: Map<string, MemoEntry>;
};

const stack: MemoFrame[] = [];

function createFunctionIds(): (fn: object) => number {
  const ids = new WeakMap<object, number>();
  let nextId = 1;
  return (fn) => {
    const known = ids.get(fn);
    if (known !== undefined) return known;
    const id = nextId;
    nextId += 1;
    ids.set(fn, id);
    return id;
  };
}

const idOf = createFunctionIds();

function keyOf(fn: object, args: readonly unknown[]): string {
  return `${String(idOf(fn))}:${fingerprint(args)}`;
}

function isProducedBy<T>(
  fn: object,
  entry: MemoEntry
): entry is MemoEntry & { readonly value: T } {
  return entry.producer === fn;
}

export function pushMemoFrame(): void {
  stack.push({ cache: new Map() });
}

export function popMemoFrame(): void {
  stack.pop();
}

export async function memoRead<S, A extends unknown[], T>(
  fn: (s: S, ...args: A) => T | Promise<T>,
  surface: S,
  args: A
): Promise<T> {
  const frame = stack[stack.length - 1];
  if (frame === undefined) {
    return await fn(surface, ...args);
  }
  const k = keyOf(fn, args);
  const cached = frame.cache.get(k);
  if (cached !== undefined && isProducedBy<T>(fn, cached)) {
    return cached.value;
  }
  const value = await fn(surface, ...args);
  frame.cache.set(k, { producer: fn, value });
  return value;
}

export function snapshotMemo(): Record<string, unknown> {
  const frame = stack[stack.length - 1];
  if (frame === undefined) return {};
  const out: Record<string, unknown> = {};
  for (const [k, entry] of frame.cache) out[k] = entry.value;
  return out;
}
