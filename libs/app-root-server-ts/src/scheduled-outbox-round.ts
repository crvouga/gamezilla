import { runOutboxDrainRound } from '@pkgs/outbox-shared-ts/drain-round';
import { ensureRecurringOutboxEvents } from '@pkgs/outbox-shared-ts/recurring';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createMonotonicCheckpoint } from '@pkgs/sync-engine-shared-ts/commit-checkpoint';
import { reconcileConfirmedChanges } from './change-reconciliation';
import {
  drainAndNotifyOutbox,
  getOutboxConsumerRegistry,
} from './outbox-drain';
import type { ServerHosts } from './server-hosts';

type ScheduledRoundArgs = Omit<
  Parameters<typeof drainAndNotifyOutbox>[0],
  'eventIds' | 'causationIds' | 'eventTypes' | 'reconcileSinceMs'
> & { readonly hosts?: ServerHosts };

const LIVE_ONLINE_CUTOFF_MS = 40_000;

function isMissingLiveSessionsTable(error: unknown): boolean {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '42P01'
  ) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /no such table|does not exist/i.test(message);
}

async function sweepQuietLiveSessions(
  db: SqlClient,
  nowMs: number
): Promise<void> {
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(nowMs - LIVE_ONLINE_CUTOFF_MS).toISOString();
  try {
    await db.run(
      sql`UPDATE population_live_sessions SET deleted_at = ${nowIso}, updated_at = ${nowIso}, frame = NULL WHERE deleted_at IS NULL AND heartbeat_at <= ${cutoffIso}`
    );
  } catch (error: unknown) {
    if (!isMissingLiveSessionsTable(error)) throw error;
  }
}

export async function runScheduledOutboxRound(
  roundArgs: ScheduledRoundArgs
): Promise<number> {
  const { hosts, ...args } = roundArgs;
  const registry = args.consumerRegistry ?? getOutboxConsumerRegistry();
  const nextCheckpoint =
    args.nextCheckpoint ?? createMonotonicCheckpoint(args.clock.now).next;
  const round = await runOutboxDrainRound(
    { ...args, registry },
    async ({ reconcileSinceMs }) => {
      await syncOutboxSubscriptions(args.db, { clock: args.clock, registry });
      await ensureRecurringOutboxEvents(args.db, {
        clock: args.clock,
        registry,
      });
      await sweepQuietLiveSessions(args.db, args.clock.now());
      const processed = await drainAndNotifyOutbox({
        ...args,
        nextCheckpoint,
        consumerRegistry: registry,
        reconcileSinceMs,
      });
      await reconcileConfirmedChanges(args);
      const operations =
        (await hosts?.operations
          .current()
          ?.runDue(args.db, args.objectStore)) ?? 0;
      const events =
        (await hosts?.externalEvents.current()?.drain(args.db)) ?? 0;
      const settled =
        operations + events > 0
          ? await drainAndNotifyOutbox({
              ...args,
              nextCheckpoint,
              consumerRegistry: registry,
              reconcileSinceMs,
            })
          : 0;
      return processed + operations + events + settled;
    }
  );
  return round.ran ? round.value : 0;
}
