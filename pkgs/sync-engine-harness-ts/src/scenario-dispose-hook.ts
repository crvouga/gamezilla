type DisposableKit = {
  dispose(): Promise<void>;
};

type AfterEachModule = {
  readonly afterEach: (fn: () => unknown) => void;
};

function isAfterEachModule(value: unknown): value is AfterEachModule {
  return (
    typeof value === 'object' &&
    value !== null &&
    'afterEach' in value &&
    typeof value.afterEach === 'function'
  );
}

async function disposeAll(kits: readonly DisposableKit[]): Promise<void> {
  const failures: unknown[] = [];
  for (const kit of kits) {
    try {
      await kit.dispose();
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `harness: ${failures.length} scenario kit(s) failed to dispose after the test`
    );
  }
}

function createKitRegistry() {
  const openKits = new Set<DisposableKit>();
  let installed = false;

  function ensureAfterEach(): void {
    if (installed) return;
    installed = true;
    try {
      const loaded: unknown = require('bun:test');
      if (!isAfterEachModule(loaded)) {
        throw new Error('bun:test does not export afterEach');
      }
      loaded.afterEach(async () => {
        const pending = [...openKits];
        openKits.clear();
        await disposeAll(pending);
      });
    } catch {
      installed = false;
    }
  }

  return {
    add(surface: DisposableKit): void {
      openKits.add(surface);
      ensureAfterEach();
    },
    delete(surface: DisposableKit): void {
      openKits.delete(surface);
    },
  };
}

const kits = createKitRegistry();

export function registerKit(surface: DisposableKit): void {
  kits.add(surface);
}

export function unregisterKit(surface: DisposableKit): void {
  kits.delete(surface);
}
