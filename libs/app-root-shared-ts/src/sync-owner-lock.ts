// @io-wall-ok platform
export function syncOwnerLockName(dbName: string): string {
  return `sync-owner:${dbName}`;
}

export type SyncOwnerLease = {
  readonly isOwner: boolean;
  readonly release: () => void;
};

const OWNER_WITHOUT_LOCK: SyncOwnerLease = {
  isOwner: true,
  release: () => undefined,
};

function readLockManager(): LockManager | null {
  const locks: LockManager | undefined =
    typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ?? null;
}

function heldLease(): {
  readonly lease: SyncOwnerLease;
  readonly hold: Promise<void>;
} {
  let released = false;
  let releaseHold: (() => void) | null = null;
  const hold = new Promise<void>((release) => {
    releaseHold = release;
  });
  return {
    hold,
    lease: {
      isOwner: true,
      release: () => {
        if (released) return;
        released = true;
        releaseHold?.();
      },
    },
  };
}

export async function tryAcquireSyncOwnerLease(
  dbName: string
): Promise<SyncOwnerLease> {
  const locks = readLockManager();
  if (locks === null) return OWNER_WITHOUT_LOCK;

  return new Promise<SyncOwnerLease>((resolve) => {
    const ownAlone = (): void => resolve(OWNER_WITHOUT_LOCK);
    const onLock = (lock: unknown): Promise<void> | undefined => {
      if (lock === null) {
        resolve({ isOwner: false, release: () => undefined });
        return undefined;
      }
      const held = heldLease();
      resolve(held.lease);
      return held.hold;
    };
    try {
      locks
        .request(
          syncOwnerLockName(dbName),
          { mode: 'exclusive', ifAvailable: true },
          onLock
        )
        .catch(ownAlone);
    } catch {
      ownAlone();
    }
  });
}
