type LockDbSessionHooks = {
  suspend: () => Promise<void>;
  resume: () => Promise<void>;
};

export type LockDbSession = {
  register: (next: LockDbSessionHooks | null) => void;
  withSuspended: <T>(fn: () => Promise<T>) => Promise<T>;
};

export function createLockDbSession(): LockDbSession {
  let hooks: LockDbSessionHooks | null = null;

  const withSuspended = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (hooks === null) {
      return fn();
    }
    await hooks.suspend();
    try {
      return await fn();
    } finally {
      await hooks.resume();
    }
  };

  return {
    register: (next) => {
      hooks = next;
    },
    withSuspended,
  };
}
