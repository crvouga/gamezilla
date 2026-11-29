import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

/**
 * How long a round owns its schedule. Rounds have taken up to about a minute
 * and a half, so a live round keeps it; a round whose Worker died frees it for
 * the next one. Delivery leases still keep a round that outlives it safe.
 */
export const OUTBOX_DRAIN_ROUND_LEASE_MS = 5 * 60_000;

const SCHEDULED_ROUND = 'scheduled';

export type DrainRoundDeps = {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
};

export type DrainRoundResult<T> =
  | { readonly ran: true; readonly value: T }
  | { readonly ran: false };

/**
 * Run one scheduled drain round unless another round still holds the schedule.
 * The hold lives in the database because overlapping rounds run in different
 * Worker invocations, which share nothing else.
 */
export async function runOutboxDrainRound<T>(
  deps: DrainRoundDeps,
  run: () => Promise<T>
): Promise<DrainRoundResult<T>> {
  const holder = deps.createId();
  if (!(await acquireRound(deps, holder))) return { ran: false };
  let value: T;
  try {
    value = await run();
  } catch (error) {
    // The lease expires on its own; the drain's failure is the one to report.
    await releaseRound(deps, holder).catch(() => undefined);
    throw error;
  }
  await releaseRound(deps, holder);
  return { ran: true, value };
}

async function acquireRound(
  deps: DrainRoundDeps,
  holder: string
): Promise<boolean> {
  const now = deps.clock.now();
  const nowIso = new Date(now).toISOString();
  const heldUntil = new Date(now + OUTBOX_DRAIN_ROUND_LEASE_MS).toISOString();
  const rows = await deps.db.transaction((tx) =>
    tx.query(sql<{ holder: string }>`
      INSERT INTO outbox_drain_rounds (
        id, holder, held_until, created_at, updated_at, deleted_at
      ) VALUES (
        ${SCHEDULED_ROUND}, ${holder}, ${heldUntil}, ${nowIso}, ${nowIso}, ${null}
      )
      ON CONFLICT (id) DO UPDATE
         SET holder = excluded.holder,
             held_until = excluded.held_until,
             updated_at = excluded.updated_at
       WHERE outbox_drain_rounds.held_until <= ${nowIso}
      RETURNING holder
    `)
  );
  return rows.length > 0;
}

/** Frees the schedule only while this round still holds it. */
async function releaseRound(
  deps: DrainRoundDeps,
  holder: string
): Promise<void> {
  const nowIso = new Date(deps.clock.now()).toISOString();
  await deps.db.transaction((tx) =>
    tx.run(sql`
      UPDATE outbox_drain_rounds
         SET held_until = ${nowIso},
             updated_at = ${nowIso}
       WHERE id = ${SCHEDULED_ROUND} AND holder = ${holder}
    `)
  );
}
