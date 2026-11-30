export type Deferred<T> = {
  readonly load: () => Promise<T>;
  readonly peek: () => T | undefined;
};

const declared: (() => Promise<unknown>)[] = [];

export function registerDeferred(load: () => Promise<unknown>): void {
  declared.push(load);
}

export function deferredModule<T>(load: () => Promise<T>): Deferred<T> {
  let loaded: { readonly value: T } | undefined;
  let pending: Promise<T> | undefined;
  const once = (): Promise<T> => {
    if (loaded !== undefined) return Promise.resolve(loaded.value);
    pending ??= load().then(
      (value) => {
        loaded = { value };
        return value;
      },
      (error: unknown) => {
        pending = undefined;
        throw error;
      }
    );
    return pending;
  };
  registerDeferred(once);
  return { load: once, peek: () => loaded?.value };
}

export async function prefetchDeferred(): Promise<void> {
  await Promise.allSettled(declared.map((load) => load()));
}
