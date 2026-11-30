type DisposableKit = {
  dispose(): Promise<void>;
};

const openKits = new Set<DisposableKit>();
let installed = false;

export function registerKit(surface: DisposableKit): void {
  openKits.add(surface);
  ensureAfterEach();
}

export function unregisterKit(surface: DisposableKit): void {
  openKits.delete(surface);
}

function ensureAfterEach(): void {
  if (installed) return;
  installed = true;
  try {
    const { afterEach } = require('bun:test') as {
      afterEach: (fn: () => unknown) => void;
    };
    afterEach(async () => {
      const pending = [...openKits];
      openKits.clear();
      for (const surface of pending) {
        try {
          await surface.dispose();
        } catch {}
      }
    });
  } catch {
    installed = false;
  }
}
