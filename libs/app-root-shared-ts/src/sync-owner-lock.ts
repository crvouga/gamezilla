// @io-wall-ok platform
import {
  OWNER_WITHOUT_LOCK,
  type SyncLeasePort,
  type SyncOwnerLease,
} from './sync-lease-port';

export type { SyncLeasePort, SyncOwnerLease };

export function syncOwnerLockName(dbName: string): string {
  return `sync-owner:${dbName}`;
}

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

export function wallWebSyncLeasePort(): SyncLeasePort {
  return {
    acquire: (dbName) => tryAcquireSyncOwnerLease(dbName),
  };
}
