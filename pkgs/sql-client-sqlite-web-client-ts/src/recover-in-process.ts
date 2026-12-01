// @io-wall-ok network process platform
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  openWithWaitRetry,
  sleepMs,
} from '@pkgs/sql-client-sqlite-web-shared-ts/open-retry';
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

export async function forceReleaseSharedWorkerOwners(
  timers: Timers,
  sharedWorkerUrl: string = DEFAULT_DB_HOST_SHARED_WORKER_URL,
  protocolVersion: number = SQL_DB_HOST_PROTOCOL_VERSION
): Promise<boolean> {
  if (typeof SharedWorker === 'undefined') {
    return false;
  }
  try {
    const worker = new SharedWorker(sharedWorkerUrl, {
      name: sqlDbHostSharedWorkerName(protocolVersion),
      type: 'module',
    });
    const port = worker.port;
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        try {
          port.close();
        } catch {}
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
      timers.setTimeout(() => done(false), FORCE_RELEASE_WAIT_MS);
    });
  } catch {
    return false;
  }
}

let wipeRequestSeq = 0;

async function notifyPeersToDropHandles(
  timers: Timers,
  wipeChannel: string
): Promise<void> {
  if (typeof BroadcastChannel === 'undefined') return;
  wipeRequestSeq += 1;
  const requestId = `wipe_${wipeRequestSeq}`;
  const channel = new BroadcastChannel(wipeChannel);
  try {
    channel.postMessage({ type: 'prepare-wipe', requestId });
    await sleepMs(timers, PREPARE_WIPE_ACK_MS);
  } finally {
    try {
      channel.close();
    } catch {}
  }
}

async function closeLocalBudgeted(
  timers: Timers,
  closeLocal: () => Promise<void>
): Promise<void> {
  const CLOSE_LOCAL_BUDGET_MS = 1_500;
  try {
    await Promise.race([closeLocal(), sleepMs(timers, CLOSE_LOCAL_BUDGET_MS)]);
  } catch {}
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
  const global = globalThis as OpfsGlobals;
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
  readonly wipeChannel: string;
  readonly returnTo?: string;
  readonly closeLocal?: () => Promise<void>;
  readonly sharedWorkerUrl?: string;
};

export async function runWebOpfsRecoveryAndReload(
  opts: RunWebOpfsRecoveryOptions
): Promise<void> {
  await notifyPeersToDropHandles(opts.timers, opts.wipeChannel);
  await forceReleaseSharedWorkerOwners(
    opts.timers,
    opts.sharedWorkerUrl ?? DEFAULT_DB_HOST_SHARED_WORKER_URL,
    SQL_DB_HOST_PROTOCOL_VERSION
  );
  if (opts.closeLocal !== undefined) {
    await closeLocalBudgeted(opts.timers, opts.closeLocal);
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
