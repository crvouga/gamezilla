type DisposableKit = {
  dispose(): Promise<void>;
};

type KitRegistry = {
  readonly register: (surface: DisposableKit) => void;
  readonly unregister: (surface: DisposableKit) => void;
};

type BunTestModule = {
  readonly afterEach: (fn: () => unknown) => void;
};

function isBunTestModule(value: unknown): value is BunTestModule {
  return (
    typeof value === 'object' &&
    value !== null &&
    'afterEach' in value &&
    typeof value.afterEach === 'function'
  );
}

function createKitRegistry(): KitRegistry {
  const openKits = new Set<DisposableKit>();
  let installed = false;

  const disposeOpenKits = async (): Promise<void> => {
    const pending = [...openKits];
    openKits.clear();
    for (const surface of pending) {
      try {
        await surface.dispose();
      } catch (error) {
        console.error('harness: scenario kit failed to dispose', error);
      }
    }
  };

  const ensureAfterEach = (): void => {
    if (installed) return;
    installed = true;
    try {
      const testModule: unknown = require('bun:test');
      if (!isBunTestModule(testModule)) {
        installed = false;
        return;
      }
      testModule.afterEach(disposeOpenKits);
    } catch {
      installed = false;
    }
  };

  return {
    register: (surface) => {
      openKits.add(surface);
      ensureAfterEach();
    },
    unregister: (surface) => {
      openKits.delete(surface);
    },
  };
}

const kitRegistry = createKitRegistry();

export function registerKit(surface: DisposableKit): void {
  kitRegistry.register(surface);
}

export function unregisterKit(surface: DisposableKit): void {
  kitRegistry.unregister(surface);
}
