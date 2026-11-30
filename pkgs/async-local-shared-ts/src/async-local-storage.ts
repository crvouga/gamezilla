import { StackAsyncLocalStorage } from './stack-async-local-storage';

type NativeAlsCtor = new <T>() => {
  run<R>(store: T, callback: (...args: unknown[]) => R, ...args: unknown[]): R;
  getStore(): T | undefined;
  enterWith(store: T): void;
  disable(): void;
  enable(): void;
};

type AlsImpl<T> = StackAsyncLocalStorage<T> | InstanceType<NativeAlsCtor>;

function resolveNativeCtor(): NativeAlsCtor | null {
  const candidate = (globalThis as { AsyncLocalStorage?: unknown })
    .AsyncLocalStorage;
  if (typeof candidate !== 'function') return null;
  try {
    const probe = new (candidate as NativeAlsCtor)<unknown>();
    if (
      typeof probe.run !== 'function' ||
      typeof probe.getStore !== 'function'
    ) {
      return null;
    }
    return candidate as NativeAlsCtor;
  } catch {
    return null;
  }
}

let cachedNativeCtor: NativeAlsCtor | null | undefined;

function getNativeCtor(): NativeAlsCtor | null {
  if (cachedNativeCtor != null) return cachedNativeCtor;
  const resolved = resolveNativeCtor();
  if (resolved != null) {
    cachedNativeCtor = resolved;
  }
  return resolved;
}

export function resetAsyncLocalNativeCtorCacheForTests(): void {
  cachedNativeCtor = undefined;
}

export class AsyncLocalStorage<T> {
  private impl: AlsImpl<T> | undefined;

  private resolveImpl(): AlsImpl<T> {
    if (this.impl !== undefined) return this.impl;
    const NativeCtor = getNativeCtor();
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
    return this.resolveImpl().getStore() as T | undefined;
  }

  run<R>(store: T, callback: (...args: never[]) => R, ...args: never[]): R {
    return this.resolveImpl().run(
      store,
      callback as (...a: unknown[]) => R,
      ...args
    );
  }
}
