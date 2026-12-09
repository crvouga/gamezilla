import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { retryConflictingTransaction } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { isTransientConflict } from '@pkgs/sql-client-root-shared-ts/transient-conflict';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { resolveRetryPolicy } from './define-consumer';
import {
  type ClaimRow,
  lockDeliveryClaim,
  markDeliveryProcessed,
} from './delivery-claim';
import type { DrainOutboxDeps } from './drain';
import type {
  OutboxAfterCommit,
  OutboxConsumerDef,
  OutboxPreparedHandler,
} from './types';

export type PendingEventRow = {
  readonly id: string;
  readonly type: string;
  readonly payload: unknown;
  readonly causation_id: string | null;
  readonly available_at: string | null;
};

export async function loadOutboxEvent(
  tx: SqlTx,
  eventId: string
): Promise<PendingEventRow | null> {
  const rows = await tx.query(sql<PendingEventRow>`
    SELECT id, type, payload, causation_id, available_at
      FROM outbox_events
     WHERE id = ${eventId}
       AND deleted_at IS NULL
     LIMIT 1
  `);
  return rows[0] ?? null;
}

export async function lockAndLoadClaim(
  tx: SqlTx,
  claim: ClaimRow,
  nowIso: string,
  preloadedEvent: PendingEventRow | undefined
): Promise<
  | { readonly locked: false }
  | { readonly locked: true; readonly event: PendingEventRow | null }
> {
  if (preloadedEvent !== undefined) {
    return (await lockDeliveryClaim(tx, claim, nowIso))
      ? { locked: true, event: preloadedEvent }
      : { locked: false };
  }
  const [locked, event] = await Promise.all([
    lockDeliveryClaim(tx, claim, nowIso),
    loadOutboxEvent(tx, claim.event_id),
  ]);
  return locked ? { locked: true, event } : { locked: false };
}

export type ParsedEventPayload =
  | { readonly ok: true; readonly payload: unknown }
  | { readonly ok: false; readonly error: string };

export function parseEventPayload(stored: unknown): ParsedEventPayload {
  if (typeof stored !== 'string') return { ok: true, payload: stored };
  try {
    const payload: unknown = JSON.parse(stored);
    return { ok: true, payload };
  } catch (error: unknown) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function runPostCommitObservers(
  observers: readonly OutboxAfterCommit[],
  db: SqlClient,
  log: ReturnType<typeof createLogger>,
  consumerId: string
): Promise<void> {
  for (const observeCommitted of observers) {
    try {
      await observeCommitted(db);
    } catch (error) {
      log.warn('outbox post-commit observation failed', { consumerId, error });
    }
  }
}

async function parkClaimInTx(args: {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly claim: ClaimRow;
  readonly consumer: OutboxConsumerDef;
  readonly error: string;
  readonly log: ReturnType<typeof createLogger>;
  readonly permanent: boolean;
}): Promise<number> {
  const { db, clock, claim, consumer, error, log, permanent } = args;
  const parked = await db.transaction(async (tx) => {
    const nowIso = new Date(clock.now()).toISOString();
    if (!(await lockDeliveryClaim(tx, claim, nowIso))) return false;
    return failDelivery({
      tx,
      clock,
      claim,
      policy: resolveRetryPolicy(consumer),
      error,
      log,
      permanent,
    });
  });
  return parked ? 1 : 0;
}

async function loadValidatedPreparedEvent(args: {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly claim: ClaimRow;
  readonly consumer: OutboxConsumerDef;
  readonly log: ReturnType<typeof createLogger>;
}): Promise<
  | {
      readonly kind: 'done';
      readonly result: { processed: number; exhausted: number };
    }
  | {
      readonly kind: 'ready';
      readonly event: PendingEventRow;
      readonly payload: unknown;
    }
> {
  const { db, clock, claim, consumer, log } = args;
  const event = await loadOutboxEvent(db, claim.event_id);
  if (event === null) {
    await db.transaction(async (tx) => {
      const nowIso = new Date(clock.now()).toISOString();
      if (await lockDeliveryClaim(tx, claim, nowIso)) {
        await markDeliveryProcessed(tx, claim, clock);
      }
    });
    return { kind: 'done', result: { processed: 1, exhausted: 0 } };
  }
  const parsed = parseEventPayload(event.payload);
  if (!parsed.ok || !consumer.on.validatePayload(parsed.payload)) {
    const error = !parsed.ok
      ? parsed.error
      : `invalid payload for ${event.type}`;
    const exhausted = await parkClaimInTx({
      db,
      clock,
      claim,
      consumer,
      error,
      log,
      permanent: true,
    });
    return { kind: 'done', result: { processed: 0, exhausted } };
  }
  return { kind: 'ready', event, payload: parsed.payload };
}

async function runPrepareStep(args: {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly objectStore?: ObjectStore;
  readonly consumer: OutboxConsumerDef;
  readonly claim: ClaimRow;
  readonly payload: unknown;
  readonly log: ReturnType<typeof createLogger>;
}): Promise<
  | { readonly ok: true; readonly runBound: OutboxPreparedHandler }
  | { readonly ok: false; readonly exhausted: number }
> {
  const { db, clock, createId, objectStore, consumer, claim, payload, log } =
    args;
  try {
    const prepare = present(consumer.prepareAndBind, 'consumer.prepareAndBind');
    const runBound = await prepare(
      {
        db,
        clock,
        createId,
        ...(objectStore === undefined ? {} : { objectStore }),
      },
      payload
    );
    return { ok: true, runBound };
  } catch (error) {
    if (isTransientConflict(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    const exhausted = await parkClaimInTx({
      db,
      clock,
      claim,
      consumer,
      error: message,
      log,
      permanent: false,
    });
    return { ok: false, exhausted };
  }
}

export async function prepareClaimOutsideTx(args: {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly objectStore?: ObjectStore;
  readonly consumer: OutboxConsumerDef;
  readonly claim: ClaimRow;
  readonly log: ReturnType<typeof createLogger>;
  readonly onReady: () => void;
}): Promise<
  | {
      readonly kind: 'done';
      readonly result: { processed: number; exhausted: number };
    }
  | {
      readonly kind: 'ready';
      readonly event: PendingEventRow;
      readonly runBound: OutboxPreparedHandler;
    }
> {
  const loaded = await loadValidatedPreparedEvent(args);
  if (loaded.kind === 'done') return loaded;
  args.onReady();
  const prep = await runPrepareStep({ ...args, payload: loaded.payload });
  if (!prep.ok) {
    return {
      kind: 'done',
      result: { processed: 0, exhausted: prep.exhausted },
    };
  }
  return { kind: 'ready', event: loaded.event, runBound: prep.runBound };
}

export const EXHAUSTED_DELIVERY_RETRY_INTERVAL_MS = 60 * 60_000;

const UNREADABLE_DELIVERY_SET_ASIDE_MS = 365 * 24 * 60 * 60_000;

export async function failDelivery(args: {
  readonly tx: SqlTx;
  readonly clock: Clock;
  readonly claim: ClaimRow;
  readonly policy: ReturnType<typeof resolveRetryPolicy>;
  readonly error: string;
  readonly log: ReturnType<typeof createLogger>;
  readonly permanent: boolean;
}): Promise<boolean> {
  const { tx, clock, claim, policy, error, log, permanent } = args;
  const attempts = claim.attempts + 1;
  const nowMs = clock.now();
  if (permanent || attempts >= policy.maxAttempts) {
    log.error('outbox delivery exhausted', {
      eventId: claim.event_id,
      consumerId: claim.consumer_id,
      attempts,
      error,
    });
    const setAsideUntil = new Date(
      nowMs +
        (permanent
          ? UNREADABLE_DELIVERY_SET_ASIDE_MS
          : EXHAUSTED_DELIVERY_RETRY_INTERVAL_MS)
    ).toISOString();
    await tx.run(sql`
      UPDATE outbox_deliveries
         SET attempts = ${attempts},
             available_at = ${setAsideUntil},
             claimed_until = ${null},
             last_error = ${error}
       WHERE event_id = ${claim.event_id}
         AND consumer_id = ${claim.consumer_id}
    `);
    return true;
  }
  const backoff =
    policy.backoffMs[
      Math.max(0, Math.min(attempts - 1, policy.backoffMs.length - 1))
    ] ?? 60_000;
  const availableAt = new Date(nowMs + backoff).toISOString();
  log.warn('outbox delivery failed; retry scheduled', {
    eventId: claim.event_id,
    consumerId: claim.consumer_id,
    attempts,
    availableAt,
    error,
  });
  await tx.run(sql`
    UPDATE outbox_deliveries
       SET attempts = ${attempts},
           available_at = ${availableAt},
           claimed_until = ${null},
           last_error = ${error}
     WHERE event_id = ${claim.event_id}
       AND consumer_id = ${claim.consumer_id}
  `);
  return false;
}

export async function rescheduleConflict(
  deps: DrainOutboxDeps,
  claim: ClaimRow,
  error: unknown
): Promise<void> {
  const consumer = deps.registry.get(claim.consumer_id);
  if (consumer === undefined) throw error;
  const policy = resolveRetryPolicy(consumer);
  const delay =
    policy.backoffMs[
      Math.max(0, Math.min(claim.attempts - 1, policy.backoffMs.length - 1))
    ] ?? 60_000;
  const message = error instanceof Error ? error.message : String(error);
  await retryConflictingTransaction(deps.db, (tx) => {
    const now = deps.clock.now();
    return tx.run(sql`
        UPDATE outbox_deliveries
           SET available_at = ${new Date(now + delay).toISOString()},
               claimed_until = ${null},
               last_error = ${message}
         WHERE event_id = ${claim.event_id} AND consumer_id = ${claim.consumer_id}
           AND attempts = ${claim.attempts} AND processed_at IS NULL
           AND deleted_at IS NULL
           AND claimed_until = ${claim.claimed_until}
           AND available_at <= ${new Date(now).toISOString()}
      `);
  });
}
