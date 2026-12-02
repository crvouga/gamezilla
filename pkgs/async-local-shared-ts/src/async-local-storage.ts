import { StackAsyncLocalStorage } from './stack-async-local-storage';

type NativeAlsInstance<T> = {
  run<R>(store: T, callback: (...args: never[]) => R, ...args: never[]): R;
  getStore(): T | undefined;
  enterWith(store: T): void;
  disable(): void;
  enable(): void;
};

type NativeAlsCtor = new <T>() => NativeAlsInstance<T>;

type AlsImpl<T> = StackAsyncLocalStorage<T> | NativeAlsInstance<T>;

function hasRunAndGetStore(value: unknown): boolean {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return false;
  }
  return (
    typeof Reflect.get(value, 'run') === 'function' &&
    typeof Reflect.get(value, 'getStore') === 'function'
  );
}

function isNativeCtor(value: unknown): value is NativeAlsCtor {
  if (typeof value !== 'function') return false;
  try {
    const probe: unknown = Reflect.construct(value, []);
    return hasRunAndGetStore(probe);
  } catch {
    return false;
  }
}

type GlobalAlsView = { AsyncLocalStorage?: unknown; [key: string]: unknown };

function resolveNativeCtor(): NativeAlsCtor | null {
  const view: GlobalAlsView = globalThis;
  const candidate = view.AsyncLocalStorage;
  return isNativeCtor(candidate) ? candidate : null;
}

// Holds the resolved native constructor. The cache is owned by this factory
// instance rather than by a module-level binding.
function createNativeCtorCache() {
  let cached: NativeAlsCtor | undefined;
  return {
    get(): NativeAlsCtor | null {
      if (cached !== undefined) return cached;
      const resolved = resolveNativeCtor();
      if (resolved !== null) cached = resolved;
      return resolved;
    },
    reset(): void {
      cached = undefined;
    },
  };
}

const nativeCtorCache = createNativeCtorCache();

export function resetAsyncLocalNativeCtorCacheForTests(): void {
  nativeCtorCache.reset();
}

export class AsyncLocalStorage<T> {
  private impl: AlsImpl<T> | undefined;

  private resolveImpl(): AlsImpl<T> {
    if (this.impl !== undefined) return this.impl;
    const NativeCtor = nativeCtorCache.get();
    this.impl =
      NativeCtor != null
        ? new NativeCtor<T>()
        : new StackAsyncLocalStorage<T>();
    return this.impl;
  }

  disable(): void {
    this.resolveImpl().disable();
  }

  enable(): void {
    this.resolveImpl().enable();
  }

  enterWith(store: T): void {
    this.resolveImpl().enterWith(store);
  }

  getStore(): T | undefined {
    return this.resolveImpl().getStore();
  }

  run<R>(store: T, callback: (...args: never[]) => R, ...args: never[]): R {
    return this.resolveImpl().run(store, callback, ...args);
  }
}
