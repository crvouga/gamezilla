import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import type { ClientSlot } from './owner-cleanup';
import { disconnectSlot } from './owner-cleanup';
import type { SqlOwner } from './sql-owner';

export type HarnessOpfsStore = {
  readonly capacity: number;
  paths: Set<string>;
  corrupt: boolean;
  image: Uint8Array | null;
};

export function createHarnessOpfsStore(args?: {
  readonly capacity?: number;
}): HarnessOpfsStore {
  return {
    capacity: args?.capacity ?? 6,
    paths: new Set(),
    corrupt: false,
    image: null,
  };
}

export function fillHarnessOpfsPool(store: HarnessOpfsStore): void {
  store.paths.clear();
  for (let i = 0; i < store.capacity; i++) {
    store.paths.add(`junk_${i}`);
  }
}

export function corruptHarnessOpfsStore(store: HarnessOpfsStore): void {
  store.corrupt = true;
}

type OwnerContext = {
  readonly slot: ClientSlot<SqlClientImplMockingbirdSqlite>;
  readonly dbName: string;
  readonly store: HarnessOpfsStore;
  readonly logger: Logger;
};

function associate(store: HarnessOpfsStore, dbName: string): void {
  if (store.corrupt) {
    throw new Error('file is not a database');
  }
  if (store.paths.has(dbName)) {
    return;
  }
  if (store.paths.size >= store.capacity) {
    throw new Error('cannot create file');
  }
  store.paths.add(dbName);
}

function toOpenError(error: unknown): unknown {
  if (error instanceof Error && /cannot create file/i.test(error.message)) {
    return new Error(`Error: sqlite3_open_v2 (${error.message})`, {
      cause: error,
    });
  }
  return error;
}

function associateForOpen(store: HarnessOpfsStore, dbName: string): void {
  try {
    associate(store, dbName);
  } catch (error: unknown) {
    throw toOpenError(error);
  }
}

async function openClient(
  ctx: OwnerContext
): Promise<SqlClientImplMockingbirdSqlite> {
  await disconnectSlot(ctx.slot, ctx.logger);
  associateForOpen(ctx.store, ctx.dbName);
  const client = SqlClientImplMockingbirdSqlite.open();
  ctx.slot.client = client;
  await client.connect();
  if (ctx.store.image !== null) {
    client.importDatabaseBytes(ctx.store.image);
  }
  return client;
}

async function closeClient(ctx: OwnerContext): Promise<void> {
  if (ctx.slot.client === null) return;
  await disconnectSlot(ctx.slot, ctx.logger);
  ctx.store.paths.delete(ctx.dbName);
}

async function resetHarnessStore(ctx: OwnerContext): Promise<void> {
  await disconnectSlot(ctx.slot, ctx.logger);
  ctx.store.paths.clear();
  ctx.store.corrupt = false;
  ctx.store.image = null;
}

export function createHarnessOpfsSqlOwner(args: {
  readonly dbName: string;
  readonly store: HarnessOpfsStore;
  readonly logger: Logger;
}): SqlOwner {
  const ctx: OwnerContext = {
    slot: { client: null },
    dbName: args.dbName,
    store: args.store,
    logger: args.logger,
  };
  return {
    open: () => openClient(ctx),
    close: () => closeClient(ctx),
    release: () => {
      ctx.slot.client = null;
      ctx.store.paths.delete(ctx.dbName);
    },
    resetStore: () => resetHarnessStore(ctx),
  };
}

export function isHarnessOpfsSqlClient(client: SqlClient): boolean {
  return client instanceof SqlClientImplMockingbirdSqlite;
}
