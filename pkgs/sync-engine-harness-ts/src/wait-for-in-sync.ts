import type { Scheduler as VirtualScheduler } from '@pkgs/harness-root-shared-ts/scheduler';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { reconcileOptimisticPeerMarkers } from '@pkgs/sync-engine-client-ts/optimistic-peer-rows';
import { recordBestEffortFailure } from './best-effort-failure';
import type { HarnessClient } from './client';
import { RELIABLE_FAULTS } from './faults';
import type { HarnessDomainPack } from './harness-domain-pack';
import type { InvariantViolation } from './invariant-tracker';
import {
  checkPostInSyncInvariants,
  isClosedDatabaseError,
  isDbOpen,
} from './invariants';
import type { NetEffectRegistry } from './net-effect';
import type { SyncNetwork } from './network';
import type { HarnessServer } from './server';

export type RecoverAllCtx = {
  readonly network: SyncNetwork;
  readonly clients: ReadonlyMap<string, HarnessClient>;
  readonly netEffects: NetEffectRegistry;
  readonly restoreInfra?: () => Promise<void>;
  readonly clearEdgeFaults?: () => void;
};

export type DomainInSyncCtx = {
  readonly clients: ReadonlyMap<string, HarnessClient>;
  readonly server: HarnessServer;
  readonly domain: HarnessDomainPack;
};

export type DrainUntilConvergedCtx = {
  readonly scheduler: VirtualScheduler;
  readonly clients: ReadonlyMap<string, HarnessClient>;
  readonly server: HarnessServer;
  readonly seed: bigint;
  readonly domain: HarnessDomainPack;
  readonly now: () => number;
};

async function openClientSnapshots(
  clients: ReadonlyMap<string, HarnessClient>
): Promise<readonly { readonly label: string; readonly db: SqlClient }[]> {
  const out: { label: string; db: SqlClient }[] = [];
  for (const c of clients.values()) {
    if (await isDbOpen(c.db)) out.push({ label: c.id, db: c.db });
  }
  return out;
}

function nudgeClients(clients: ReadonlyMap<string, HarnessClient>): void {
  for (const client of clients.values()) {
    client.engine.wakeUploads();
    void client.engine
      .refreshQueries()
      .catch((error: unknown) =>
        recordBestEffortFailure('query refresh nudge', error)
      );
  }
}

export async function recoverAllImpl(ctx: RecoverAllCtx): Promise<void> {
  ctx.clearEdgeFaults?.();
  ctx.network.releaseAll();
  ctx.network.restoreAllNetwork();
  ctx.network.clearNodeFaults();
  ctx.network.setDefaultFaults(RELIABLE_FAULTS);
  ctx.netEffects.neutralizeAll();
  if (ctx.restoreInfra !== undefined) {
    await ctx.restoreInfra();
  }
  for (const client of ctx.clients.values()) {
    client.lifecycle.setOnline(true);
    client.lifecycle.setForeground(true);
    await client.engine.connect();
  }
}

export async function checkDomainInSync(
  ctx: DomainInSyncCtx
): Promise<InvariantViolation | null> {
  let domain: InvariantViolation | null;
  try {
    domain = await ctx.domain.checkAllInSync({
      clients: await openClientSnapshots(ctx.clients),
      serverDb: ctx.server.db,
    });
  } catch (error) {
    if (isClosedDatabaseError(error)) {
      return {
        invariant: 'convergence',
        detail: 'closed database during domain check',
      };
    }
    throw error;
  }
  if (domain !== null) return domain;
  for (const client of ctx.clients.values()) {
    let post: InvariantViolation | null;
    try {
      post = await checkPostInSyncInvariants(client.db);
    } catch (error) {
      if (isClosedDatabaseError(error)) continue;
      throw error;
    }
    if (post !== null) {
      return {
        invariant: 'convergence',
        detail: `${post.invariant}: ${post.detail}`,
      };
    }
  }
  return null;
}

async function checkDomainOnly(
  ctx: DrainUntilConvergedCtx
): Promise<InvariantViolation | null> {
  try {
    return await ctx.domain.checkAllInSync({
      clients: await openClientSnapshots(ctx.clients),
      serverDb: ctx.server.db,
    });
  } catch (error) {
    if (isClosedDatabaseError(error)) {
      return {
        invariant: 'convergence',
        detail: 'closed database during domain check',
      };
    }
    throw error;
  }
}

async function drainScheduler(ctx: DrainUntilConvergedCtx): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    if (ctx.scheduler.pendingTaskCount() === 0) return;
    await ctx.scheduler.runFor(250);
  }
}

async function settleOnce(
  ctx: DrainUntilConvergedCtx
): Promise<InvariantViolation | null> {
  nudgeClients(ctx.clients);
  await drainScheduler(ctx);
  let domain = await checkDomainOnly(ctx);
  if (domain !== null) return domain;
  const nowIso = new Date(ctx.now()).toISOString();
  for (const client of ctx.clients.values()) {
    try {
      await client.db.transaction(async (tx) => {
        await reconcileOptimisticPeerMarkers(tx, nowIso);
      });
    } catch (error) {
      if (isClosedDatabaseError(error)) continue;
      throw error;
    }
  }
  domain = await checkDomainOnly(ctx);
  if (domain !== null) return domain;
  for (const client of ctx.clients.values()) {
    let post: InvariantViolation | null;
    try {
      post = await checkPostInSyncInvariants(client.db);
    } catch (error) {
      if (isClosedDatabaseError(error)) continue;
      throw error;
    }
    if (post !== null) {
      return {
        invariant: 'convergence',
        detail: `${post.invariant}: ${post.detail}`,
      };
    }
  }
  await drainScheduler(ctx);
  return checkDomainOnly(ctx);
}

export async function drainUntilInSyncImpl(
  ctx: DrainUntilConvergedCtx
): Promise<void> {
  let last: InvariantViolation | null = null;
  for (let i = 0; i < 60; i += 1) {
    last = await settleOnce(ctx);
    if (last === null) return;
  }
  throw new Error(
    `convergence failed seed=${ctx.seed.toString(16)} now=${ctx.now()} ${last?.detail ?? ''}`
  );
}
