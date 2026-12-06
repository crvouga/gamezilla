import type { Client } from '@libs/app-root-client-ts/create-client';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import {
  mapSqlPerTable,
  runSqlChunks,
} from '@pkgs/sql-root-shared-ts/sql-batches';
import type { HarnessSql } from './sql-types';

type UnderlyingScheduler = Session['scheduler']['underlying'];

type DrainCtx = {
  readonly clock: Clock;
  readonly scheduler: UnderlyingScheduler;
  readonly serverHandle: HarnessSql;
  readonly harness: { clientSql(id: string): HarnessSql | undefined };
  readonly clientSqlByAddress: Map<string, HarnessSql>;
  readonly maps: {
    readonly lives: {
      readonly get: (id: string) => Client | undefined;
      readonly values: () => IterableIterator<Client>;
    };
  };
};

function peekEngine(live: Client) {
  const ns = live.env.resolveDatabaseName({ userId: '' });
  return live.syncEnginePool.peekReady(ns);
}

async function pendingMutationTotal(
  ctx: DrainCtx,
  clientIds: readonly string[]
): Promise<number> {
  let total = 0;
  for (const clientId of clientIds) {
    const live = ctx.maps.lives.get(clientId);
    if (live === undefined) continue;
    const engine = peekEngine(live);
    if (engine === null) continue;
    total += await engine.pendingMutationCount();
  }
  return total;
}

function wakeAllUploads(ctx: DrainCtx): void {
  for (const live of ctx.maps.lives.values()) {
    peekEngine(live)?.wakeUploads();
  }
}

export async function awaitProductHarnessMutationDrain(
  ctx: DrainCtx,
  clientIds: readonly string[]
): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    wakeAllUploads(ctx);
    if ((await pendingMutationTotal(ctx, clientIds)) === 0) return;
    await ctx.scheduler.runFor(25);
    await Promise.resolve();
  }
}

type ProfileSnapRow = {
  readonly id: string;
  readonly created_at: string | null;
  readonly updated_at: string | null;
  readonly deleted_at: string | null;
  readonly username: string | null;
  readonly avatar_config: string | null;
  readonly username_changed_at: string | null;
  readonly username_norm: string | null;
};

function clientSqlHandle(
  ctx: DrainCtx,
  clientId: string
): HarnessSql | undefined {
  return (
    ctx.clientSqlByAddress.get(clientId) ?? ctx.harness.clientSql(clientId)
  );
}

export async function reconcileServerProfilesFromClients(
  ctx: DrainCtx,
  clientIds: readonly string[]
): Promise<void> {
  const handles = clientIds
    .map((clientId) => clientSqlHandle(ctx, clientId))
    .filter((handle): handle is HarnessSql => handle !== undefined);
  const perClient = await mapSqlPerTable(handles, (handle) =>
    handle.sqlClient.query(sql<ProfileSnapRow>`
      SELECT
        id,
        created_at,
        updated_at,
        deleted_at,
        username,
        avatar_config,
        username_changed_at,
        username_norm
      FROM profile
    `)
  );
  const byId = new Map<string, ProfileSnapRow>();
  for (const rows of perClient) {
    for (const row of rows) byId.set(row.id, row);
  }
  await runSqlChunks([...byId.values()], 50, async (chunk) => {
    const values = chunk.map((row) => [
      row.id,
      row.created_at,
      row.updated_at,
      row.deleted_at,
      row.username,
      row.avatar_config,
      row.username_changed_at,
      row.username_norm,
    ]);
    await ctx.serverHandle.sqlClient.run(sql`
      INSERT INTO profile (
        id,
        created_at,
        updated_at,
        deleted_at,
        username,
        avatar_config,
        username_changed_at,
        username_norm
      ) VALUES ${bulk(values)}
      ON CONFLICT (id) DO UPDATE SET
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at,
        username = excluded.username,
        avatar_config = excluded.avatar_config,
        username_changed_at = excluded.username_changed_at,
        username_norm = excluded.username_norm
    `);
  });
}
