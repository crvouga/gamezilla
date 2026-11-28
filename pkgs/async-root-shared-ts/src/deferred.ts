/**
 * Code kept out of a program's first load, and the one list that loads all
 * of it later.
 *
 * Declaring a deferred load registers it: {@link prefetchDeferred} starts
 * every load declared so far, so a module reached from the first load
 * cannot defer something that is then never fetched ahead of need. Each
 * load is cached once it succeeds; a failed load is forgotten, so the next
 * caller retries it.
 */

export type Deferred<T> = {
  /** Loads the module (once); a failed attempt is retried by the next call. */
  readonly load: () => Promise<T>;
  /** The module, if it has finished loading. */
  readonly peek: () => T | undefined;
};

const declared: (() => Promise<unknown>)[] = [];

/** Adds a load to the list {@link prefetchDeferred} runs. */
export function registerDeferred(load: () => Promise<unknown>): void {
  declared.push(load);
}

/** A module loaded on demand, and by {@link prefetchDeferred}. */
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

/**
 * Starts every deferred load declared so far; settles when each has loaded
 * or failed. A failure is left for whatever needs that module to retry.
 */
export async function prefetchDeferred(): Promise<void> {
  await Promise.allSettled(declared.map((load) => load()));
}
