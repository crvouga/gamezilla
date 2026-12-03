import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { OutboxConsumerRegistry } from './define-consumer';
import {
  hasMissingDeliveries,
  OUTBOX_RECONCILIATION_WINDOW_MS,
} from './ensure-deliveries';

export const OUTBOX_DRAIN_ROUND_LEASE_MS = 5 * 60_000;

const SCHEDULED_ROUND = 'scheduled';

export type DrainRoundDeps = {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly registry: OutboxConsumerRegistry;
};

export type ScheduledDrainRound = {
  readonly reconcileSinceMs: number;
};

export type DrainRoundResult<T> =
  | { readonly ran: true; readonly value: T }
  | { readonly ran: false };

export async function runOutboxDrainRound<T>(
  deps: DrainRoundDeps,
  run: (round: ScheduledDrainRound) => Promise<T>
): Promise<DrainRoundResult<T>> {
  const holder = deps.createId();
  const startedMs = deps.clock.now();
  const acquired = await acquireRound(deps, holder, startedMs);
  if (acquired === null) return { ran: false };
  const reconcileSinceMs =
    (acquired.reconciledUntilMs ?? startedMs) - OUTBOX_RECONCILIATION_WINDOW_MS;
  let value: T;
  try {
    value = await run({ reconcileSinceMs });
  } catch (error) {
    await releaseRound(deps, holder, null).catch(() => undefined);
    throw error;
  }
  const reconciled = !(await hasMissingDeliveries(deps.db, {
    clock: deps.clock,
    registry: deps.registry,
    reconcileSinceMs,
  }));
  await releaseRound(deps, holder, reconciled ? startedMs : null);
  return { ran: true, value };
}

async function acquireRound(
  deps: DrainRoundDeps,
  holder: string,
  now: number
): Promise<{ readonly reconciledUntilMs: number | null } | null> {
  const nowIso = new Date(now).toISOString();
  const heldUntil = new Date(now + OUTBOX_DRAIN_ROUND_LEASE_MS).toISOString();
  const rows = await deps.db.transaction((tx) =>
    tx.query(sql<{ reconciled_until: string | null }>`
      INSERT INTO outbox_drain_rounds (
        id, holder, held_until, reconciled_until, created_at, updated_at, deleted_at
      ) VALUES (
        ${SCHEDULED_ROUND}, ${holder}, ${heldUntil}, ${null}, ${nowIso}, ${nowIso}, ${null}
      )
      ON CONFLICT (id) DO UPDATE
         SET holder = excluded.holder,
             held_until = excluded.held_until,
             updated_at = excluded.updated_at
       WHERE outbox_drain_rounds.held_until <= ${nowIso}
      RETURNING reconciled_until
    `)
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    reconciledUntilMs:
      row.reconciled_until === null
        ? null
        : new Date(row.reconciled_until).getTime(),
  };
}

async function releaseRound(
  deps: DrainRoundDeps,
  holder: string,
  reconciledUntilMs: number | null
): Promise<void> {
  const nowIso = new Date(deps.clock.now()).toISOString();
  const reconciledUntil =
    reconciledUntilMs === null
      ? sql`reconciled_until`
      : sql`${new Date(reconciledUntilMs).toISOString()}`;
  await deps.db.transaction((tx) =>
    tx.run(sql`
      UPDATE outbox_drain_rounds
         SET held_until = ${nowIso},
             reconciled_until = ${reconciledUntil},
             updated_at = ${nowIso}
       WHERE id = ${SCHEDULED_ROUND} AND holder = ${holder}
    `)
  );
}
