type LockDbSessionHooks = {
  suspend: () => Promise<void>;
  resume: () => Promise<void>;
};

let hooks: LockDbSessionHooks | null = null;

export function registerLockDbSessionHooks(
  next: LockDbSessionHooks | null
): void {
  hooks = next;
}

export async function withLockDbSuspended<T>(fn: () => Promise<T>): Promise<T> {
  if (hooks === null) {
    return fn();
  }
  await hooks.suspend();
  try {
    return await fn();
  } finally {
    await hooks.resume();
  }
}
