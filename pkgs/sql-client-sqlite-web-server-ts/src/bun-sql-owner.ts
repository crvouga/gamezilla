// @io-wall-ok filesystem
import { unlinkSync } from 'node:fs';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';

// The warn side of the logger port (structurally satisfied by `Logger`), used to
// record best-effort cleanup failures instead of dropping them.
export type SqlOwnerCleanupLog = {
  readonly warn: (msg: string, context?: Record<string, unknown>) => void;
};

function recordCleanupFailure(
  log: SqlOwnerCleanupLog,
  step: string,
  error: unknown
): void {
  log.warn(`bun SQL owner cleanup: ${step} failed`, {
    error: error instanceof Error ? error.message : String(error),
  });
}

async function disconnectClient(
  client: SqlClientImplBunSqlite,
  log: SqlOwnerCleanupLog,
  step: string
): Promise<void> {
  try {
    await client.disconnect();
  } catch (error: unknown) {
    recordCleanupFailure(log, step, error);
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

function removeFile(file: string, log: SqlOwnerCleanupLog): void {
  try {
    unlinkSync(file);
  } catch (error: unknown) {
    if (!isMissingFile(error))
      recordCleanupFailure(log, `remove ${file}`, error);
  }
}

export function createBunSqlOwner(args: {
  readonly path: string;
  readonly log: SqlOwnerCleanupLog;
}): SqlOwner {
  const { log, path } = args;
  let client: SqlClientImplBunSqlite | null = null;

  return {
    open: async () => {
      if (client !== null) await disconnectClient(client, log, 'disconnect');
      client = SqlClientImplBunSqlite.open(path);
      await client.connect();
      return client;
    },
    close: async () => {
      if (client === null) return;
      await disconnectClient(client, log, 'close');
      client = null;
    },
    release: () => undefined,
    resetStore: async () => {
      if (client !== null) {
        await disconnectClient(client, log, 'disconnect');
        client = null;
      }
      removeFile(path, log);
      for (const suffix of ['-wal', '-shm', '-journal'] as const) {
        removeFile(`${path}${suffix}`, log);
      }
    },
  };
}

export function isBunSqlClient(client: SqlClient): boolean {
  return client instanceof SqlClientImplBunSqlite;
}
