// @io-wall-ok network process platform
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  openWithWaitRetry,
  sleepMs,
} from '@pkgs/sql-client-sqlite-web-shared-ts/open-retry';
import { createRpcIdFactory } from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';
import {
  SQL_DB_HOST_PROTOCOL_VERSION,
  sqlDbHostSharedWorkerName,
} from '@pkgs/sql-client-sqlite-web-shared-ts/sql-db-host-protocol';
import type { SqlOwner } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';
import { isSqlOwnerWipeWorthyError } from '@pkgs/sql-client-sqlite-web-shared-ts/sql-owner';
import { OPFS_SAH_POOL_ROOT } from './opfs-sah-pool-backend';

export const DEFAULT_DB_HOST_SHARED_WORKER_URL =
  '/sql-workers/db-host-shared-worker.js';

const FORCE_RELEASE_WAIT_MS = 5_000;

const PREPARE_WIPE_ACK_MS = 2_000;

const CLOSE_LOCAL_BUDGET_MS = 1_500;

const nextWipeRequestId = createRpcIdFactory('wipe');

// Best-effort cleanup: a failure is recorded and recovery carries on.
function closeLogged(logger: Logger, message: string, close: () => void): void {
  try {
    close();
  } catch (error: unknown) {
    logger.warn(message, { error: String(error) });
  }
}

export async function forceReleaseSharedWorkerOwners(args: {
  readonly timers: Timers;
  readonly logger: Logger;
  readonly sharedWorkerUrl?: string;
  readonly protocolVersion?: number;
}): Promise<boolean> {
  if (typeof SharedWorker === 'undefined') {
    return false;
  }
  try {
    const worker = new SharedWorker(
      args.sharedWorkerUrl ?? DEFAULT_DB_HOST_SHARED_WORKER_URL,
      {
        name: sqlDbHostSharedWorkerName(
          args.protocolVersion ?? SQL_DB_HOST_PROTOCOL_VERSION
        ),
        type: 'module',
      }
    );
    const port = worker.port;
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        closeLogged(args.logger, 'failed to close the release port', () =>
          port.close()
        );
        resolve(ok);
      };
      port.onmessage = (event: MessageEvent<{ ok?: boolean; id?: string }>) => {
        const data = event.data;
        if (data?.ok === true && data.id === 'force-release-all') {
          done(true);
        }
      };
      port.start();
      port.postMessage({
        id: 'force-release-all',
        type: 'force-release-all',
      });
      args.timers.setTimeout(() => done(false), FORCE_RELEASE_WAIT_MS);
    });
  } catch {
    return false;
  }
}

async function notifyPeersToDropHandles(
  timers: Timers,
  wipeChannel: string,
  logger: Logger
): Promise<void> {
  if (typeof BroadcastChannel === 'undefined') return;
  const requestId = nextWipeRequestId();
  const channel = new BroadcastChannel(wipeChannel);
  try {
    channel.postMessage({ type: 'prepare-wipe', requestId });
    await sleepMs(timers, PREPARE_WIPE_ACK_MS);
  } finally {
    closeLogged(logger, 'failed to close the wipe channel', () =>
      channel.close()
    );
  }
}

async function closeLocalBudgeted(
  timers: Timers,
  closeLocal: () => Promise<void>,
  logger: Logger
): Promise<void> {
  try {
    await Promise.race([closeLocal(), sleepMs(timers, CLOSE_LOCAL_BUDGET_MS)]);
  } catch (error: unknown) {
    logger.warn('local database close failed during recovery', {
      error: String(error),
    });
  }
}

type OpfsGlobals = {
  readonly navigator?: {
    readonly storage?: {
      readonly getDirectory?: () => Promise<{
        readonly removeEntry: (
          name: string,
          options?: { readonly recursive?: boolean }
        ) => Promise<void>;
      }>;
    };
  };
};

export async function wipeOpfsSahPoolStores(): Promise<void> {
  const global: OpfsGlobals = globalThis;
  const getDirectory = global.navigator?.storage?.getDirectory;
  if (typeof getDirectory !== 'function') return;
  const root = await getDirectory();
  const dirName = OPFS_SAH_POOL_ROOT.replace(/^\//, '');
  try {
    await root.removeEntry(dirName, { recursive: true });
  } catch (error: unknown) {
    if (!(error instanceof Error) || error.name !== 'NotFoundError') {
      throw error;
    }
  }
}

export type RunWebOpfsRecoveryOptions = {
  readonly timers: Timers;
  readonly logger: Logger;
  readonly wipeChannel: string;
  readonly returnTo?: string;
  readonly closeLocal?: () => Promise<void>;
  readonly sharedWorkerUrl?: string;
};

export async function runWebOpfsRecoveryAndReload(
  opts: RunWebOpfsRecoveryOptions
): Promise<void> {
  await notifyPeersToDropHandles(opts.timers, opts.wipeChannel, opts.logger);
  await forceReleaseSharedWorkerOwners({
    timers: opts.timers,
    logger: opts.logger,
    sharedWorkerUrl: opts.sharedWorkerUrl ?? DEFAULT_DB_HOST_SHARED_WORKER_URL,
    protocolVersion: SQL_DB_HOST_PROTOCOL_VERSION,
  });
  if (opts.closeLocal !== undefined) {
    await closeLocalBudgeted(opts.timers, opts.closeLocal, opts.logger);
  }
  await wipeOpfsSahPoolStores();
  if (typeof window !== 'undefined' && typeof window.location !== 'undefined') {
    window.location.reload();
    await new Promise<void>(() => {});
  }
}

export async function openSqlOwnerWithRecovery(args: {
  readonly dbName: string;
  readonly owner: SqlOwner;
  readonly timers: Timers;
  readonly logger: Logger;
  readonly migrate: (client: SqlClient) => Promise<void>;
  readonly signal?: AbortSignal;
}): Promise<SqlClient> {
  const open = () =>
    openWithWaitRetry({
      databaseName: args.dbName,
      timers: args.timers,
      logger: args.logger,
      ...(args.signal === undefined ? {} : { signal: args.signal }),
      openOnce: async () => {
        args.signal?.throwIfAborted();
        try {
          const client = await args.owner.open();
          await args.migrate(client);
          args.signal?.throwIfAborted();
          return client;
        } catch (error: unknown) {
          await args.owner.close();
          throw error;
        }
      },
    });
  try {
    return await open();
  } catch (error: unknown) {
    await args.owner.close();
    args.signal?.throwIfAborted();
    if (!isSqlOwnerWipeWorthyError(error)) throw error;
    await args.owner.resetStore();
    return open();
  }
}
