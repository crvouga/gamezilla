export type SyncOwnerLease = {
  readonly isOwner: boolean;
  readonly release: () => void;
};

export type SyncLeasePort = {
  readonly acquire: (dbName: string) => Promise<SyncOwnerLease>;
};

export const OWNER_WITHOUT_LOCK: SyncOwnerLease = {
  isOwner: true,
  release: () => undefined,
};

export function createAlwaysOwnerSyncLease(): SyncLeasePort {
  return {
    acquire: () => Promise.resolve(OWNER_WITHOUT_LOCK),
  };
}

export function createInMemorySyncLeasePort(): SyncLeasePort {
  const held = new Set<string>();
  return {
    acquire: (dbName) => {
      if (held.has(dbName)) {
        return Promise.resolve({
          isOwner: false,
          release: () => undefined,
        });
      }
      held.add(dbName);
      let released = false;
      return Promise.resolve({
        isOwner: true,
        release: () => {
          if (released) return;
          released = true;
          held.delete(dbName);
        },
      });
    },
  };
}
