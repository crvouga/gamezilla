function isThenable(value: unknown): boolean {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof Reflect.get(value, 'then') === 'function'
  );
}

// Chains `onSettled` after a promise-like result and returns the derived
// promise. The derived promise is a Promise at runtime, but the static type
// of the callback result is generic, so it is produced through Reflect.apply.
function chainSettle<R>(result: R, onSettled: () => void): R {
  const finallyOf: Function = Promise.prototype.finally;
  return Reflect.apply(finallyOf, Promise.resolve(result), [onSettled]);
}

export class StackAsyncLocalStorage<T> {
  private store: T | undefined;
  private readonly stack: Array<T | undefined> = [];

  disable(): void {}

  enable(): void {}

  enterWith(store: T): void {
    this.store = store;
  }

  getStore(): T | undefined {
    return this.store;
  }

  run<R>(store: T, callback: (...args: never[]) => R, ...args: never[]): R {
    this.stack.push(this.store);
    this.store = store;
    const restore = (): void => {
      this.store = this.stack.pop();
    };
    try {
      const result = callback(...args);
      if (isThenable(result)) return chainSettle(result, restore);
      restore();
      return result;
    } catch (err) {
      restore();
      throw err;
    }
  }
}
