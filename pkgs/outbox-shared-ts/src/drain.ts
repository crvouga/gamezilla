import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { retryConflictingTransaction } from '@pkgs/sql-client-root-shared-ts/conflict-retry';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { isTransientConflict } from '@pkgs/sql-client-root-shared-ts/transient-conflict';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { withOutboxCausation } from './causation';
import type { OutboxConsumerRegistry } from './define-consumer';
import { resolveRetryPolicy } from './define-consumer';
import {
  type ClaimRow,
  leaseDueDeliveries,
  releaseLeases,
} from './delivery-claim';
import { findMissingDeliveries, insertDeliveries } from './ensure-deliveries';
import { rescheduleConflict } from './reschedule-conflict';
import type {
  OutboxAfterCommit,
  OutboxConsumerDef,
  OutboxRetryPolicy,
} from './types';

type PendingEventRow = {
  readonly id: string;
  readonly type: string;
  readonly payload: unknown;
  readonly causation_id: string | null;
  readonly available_at: string | null;
};

export type ObserveOutboxPhase = <T>(
  phase: 'outbox-materialize' | 'outbox-claim' | 'outbox-commit',
  run: () => Promise<T>
) => Promise<T>;

export type DrainOutboxDeps = {
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly registry: OutboxConsumerRegistry;
  readonly limit?: number;
  readonly eventIds?: readonly string[];
  readonly causationIds?: readonly string[];
  readonly reconcileSinceMs?: number;
  readonly observeDelivery?: ObserveDelivery;
  readonly observePhase?: ObserveOutboxPhase;
  readonly measureDelivery?: (info: {
    readonly consumerId: string;
    readonly attempt: number;
    readonly eligibleAtMs: number;
  }) => (success: boolean) => void;
  readonly observeOldestReady?: (eligibleAtMs: number | null) => void;
  readonly observeClaimed?: (eligibleAtMs: readonly number[]) => void;
  readonly afterDelivery?: (result: DrainOutboxResult) => Promise<void>;
  readonly wrapConsumerTx?: (tx: SqlTx, consumer: OutboxConsumerDef) => SqlTx;
  readonly objectStore?: ObjectStore;
};

export type DrainOutboxResult = {
  readonly processed: number;
  readonly exhausted: number;
  readonly notifyUserIds: readonly string[];
};

export async function drainOutbox(
  deps: DrainOutboxDeps
): Promise<DrainOutboxResult> {
  if (deps.causationIds?.length === 0 || deps.eventIds?.length === 0)
    return { processed: 0, exhausted: 0, notifyUserIds: [] };
  const observe: ObserveOutboxPhase =
    deps.observePhase ?? ((_phase, run) => run());
  const limit = deps.limit ?? 50;
  const log = createLogger({
    name: 'outbox-drain',
    now: deps.clock.now,
  });
  const notifyUserIds = new Set<string>();

  const claims = await materializeClaims(deps, observe, limit);
  deps.observeOldestReady?.(
    claims.length === 0
      ? null
      : new Date(present(claims[0], 'claims[0]').available_at).getTime()
  );
  if (claims.length > 0)
    deps.observeClaimed?.(
      claims.map((claim) => new Date(claim.available_at).getTime())
    );
  let processed = 0;
  let exhausted = 0;
  for (const [index, claim] of claims.entries()) {
    const deliveryUsers = new Set<string>();
    const afterCommit: OutboxAfterCommit[] = [];
    try {
      const result = await observe('outbox-commit', () =>
        commitClaim({
          deps,
          claim,
          log,
          notifyUserIds: deliveryUsers,
          afterCommit,
        })
      );
      processed += result.processed;
      exhausted += result.exhausted;
      for (const id of deliveryUsers) notifyUserIds.add(id);
      await deps.afterDelivery?.({
        ...result,
        notifyUserIds: [...deliveryUsers].sort(),
      });
      await runPostCommitObservers(
        afterCommit,
        deps.db,
        log,
        claim.consumer_id
      );
    } catch (error) {
      await releaseLeases(deps.db, claims.slice(index)).catch(() => undefined);
      throw error;
    }
  }

  return { processed, exhausted, notifyUserIds: [...notifyUserIds].sort() };
}

async function runPostCommitObservers(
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

async function materializeClaims(
  deps: DrainOutboxDeps,
  observe: ObserveOutboxPhase,
  limit: number
): Promise<readonly ClaimRow[]> {
  const missing = await observe('outbox-materialize', () =>
    findMissingDeliveries(deps.db, deps)
  );
  return retryConflictingTransaction(deps.db, async (tx) => {
    await insertDeliveries(tx, deps, missing);
    return observe('outbox-claim', () =>
      leaseDueDeliveries(tx, {
        clock: deps.clock,
        limit,
        consumerIds: deps.registry.all().map((consumer) => consumer.id),
        ...(deps.eventIds === undefined ? {} : { eventIds: deps.eventIds }),
        ...(deps.causationIds === undefined
          ? {}
          : { causationIds: deps.causationIds }),
      })
    );
  });
}

async function commitClaim(args: {
  readonly deps: DrainOutboxDeps;
  readonly claim: ClaimRow;
  readonly log: ReturnType<typeof createLogger>;
  readonly notifyUserIds: Set<string>;
  readonly afterCommit: OutboxAfterCommit[];
}): Promise<{ processed: number; exhausted: number }> {
  const { deps, claim } = args;
  let finish = (_success: boolean): void => undefined;
  try {
    const result = await deps.db.transaction(async (tx) => {
      const locked = await tx.run(sql`
        UPDATE outbox_deliveries SET updated_at = updated_at
        WHERE event_id = ${claim.event_id} AND consumer_id = ${claim.consumer_id}
          AND attempts = ${claim.attempts} AND processed_at IS NULL
          AND deleted_at IS NULL
          AND claimed_until = ${claim.claimed_until}
          AND available_at <= ${new Date(deps.clock.now()).toISOString()}
      `);
      if (locked.changes === 0) return { processed: 0, exhausted: 0 };
      finish =
        deps.measureDelivery?.({
          consumerId: claim.consumer_id,
          attempt: claim.attempts + 1,
          eligibleAtMs: new Date(claim.available_at).getTime(),
        }) ?? finish;
      return processClaims({ ...args, tx, claims: [claim] });
    });
    finish(result.processed > 0);
    return result;
  } catch (error) {
    finish(false);
    if (!isTransientConflict(error)) throw error;
    await rescheduleConflict(deps, claim, error);
    args.notifyUserIds.clear();
    args.afterCommit.length = 0;
    return { processed: 0, exhausted: 0 };
  }
}

async function processClaims(args: {
  deps: DrainOutboxDeps;
  tx: SqlTx;
  claims: readonly ClaimRow[];
  log: ReturnType<typeof createLogger>;
  notifyUserIds: Set<string>;
  afterCommit: OutboxAfterCommit[];
}): Promise<{ processed: number; exhausted: number }> {
  const { deps, tx, claims, log, notifyUserIds } = args;
  let count = 0;
  let exhausted = 0;
  for (const claim of claims) {
    const consumer = deps.registry.get(claim.consumer_id);
    if (consumer === undefined) {
      log.warn('missing consumer for delivery', {
        consumerId: claim.consumer_id,
        eventId: claim.event_id,
      });
      continue;
    }
    const event = await loadEvent(tx, claim.event_id);
    if (event === null) {
      await markProcessed(tx, claim, deps.clock);
      count += 1;
      continue;
    }
    const result = await observeDelivery(
      {
        tx: deps.wrapConsumerTx?.(tx, consumer) ?? tx,
        transaction: tx,
        clock: deps.clock,
        createId: deps.createId,
        ...(deps.objectStore === undefined
          ? {}
          : { objectStore: deps.objectStore }),
        consumer,
        event,
        claim,
        log,
      },
      deps.observeDelivery
    );
    if (result.ok) {
      count += 1;
      addNotifyUserIds(notifyUserIds, result.notifyUserIds);
      if (result.afterCommit !== undefined)
        args.afterCommit.push(result.afterCommit);
    } else if (result.parked) {
      exhausted += 1;
    }
  }
  return { processed: count, exhausted };
}

function addNotifyUserIds(target: Set<string>, ids: readonly string[]): void {
  for (const id of ids) {
    if (id.length > 0) target.add(id);
  }
}

async function loadEvent(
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

export type DeliveryResult = {
  readonly ok: boolean;
  readonly parked: boolean;
  readonly notifyUserIds: readonly string[];
  readonly afterCommit?: OutboxAfterCommit;
  readonly failure?: string;
};

export type DeliveryInfo = {
  readonly consumerId: string;
  readonly eventType: string;
  readonly eventId: string;
  readonly attempt: number;
  readonly dueAtMs: number | null;
};

export type ObserveDelivery = (
  info: DeliveryInfo,
  run: () => Promise<DeliveryResult>
) => Promise<DeliveryResult>;

function observeDelivery(
  args: Parameters<typeof runDelivery>[0],
  observe: ObserveDelivery | undefined
): Promise<DeliveryResult> {
  const run = () => runDelivery(args);
  if (observe === undefined) return run();
  return observe(
    {
      consumerId: args.consumer.id,
      eventType: args.event.type,
      eventId: args.claim.event_id,
      attempt: args.claim.attempts + 1,
      dueAtMs:
        args.event.available_at === null
          ? null
          : new Date(args.event.available_at).getTime(),
    },
    run
  );
}

const DELIVERY_SAVEPOINT = 'outbox_delivery';

type DeliveryArgs = {
  readonly tx: SqlTx;
  readonly transaction: SqlTx;
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly objectStore?: ObjectStore;
  readonly consumer: OutboxConsumerDef;
  readonly event: PendingEventRow;
  readonly claim: ClaimRow;
  readonly log: ReturnType<typeof createLogger>;
};

type ParsedEventPayload =
  | { readonly ok: true; readonly payload: unknown }
  | { readonly ok: false; readonly error: string };

function parseEventPayload(stored: unknown): ParsedEventPayload {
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

async function runDelivery(args: DeliveryArgs): Promise<DeliveryResult> {
  const { consumer, event } = args;
  const policy = resolveRetryPolicy(consumer);
  const parsed = parseEventPayload(event.payload);
  if (!parsed.ok) {
    return parkUndeliverable(args, policy, {
      error: parsed.error,
      failure: 'payload is not valid JSON',
    });
  }
  if (!consumer.on.validatePayload(parsed.payload)) {
    const failure = `invalid payload for ${event.type}`;
    return parkUndeliverable(args, policy, { error: failure, failure });
  }
  return invokeConsumerHandler(args, policy, parsed.payload);
}

async function parkUndeliverable(
  args: DeliveryArgs,
  policy: OutboxRetryPolicy,
  reason: { readonly error: string; readonly failure: string }
): Promise<DeliveryResult> {
  return {
    ok: false,
    parked: await failDelivery({
      tx: args.tx,
      clock: args.clock,
      claim: args.claim,
      policy,
      error: reason.error,
      log: args.log,
      permanent: true,
    }),
    notifyUserIds: [],
    failure: reason.failure,
  };
}

async function invokeConsumerHandler(
  args: DeliveryArgs,
  policy: OutboxRetryPolicy,
  payload: unknown
): Promise<DeliveryResult> {
  const { tx, transaction, clock, createId, consumer, event, claim, log } =
    args;
  await transaction.run(raw(`SAVEPOINT ${DELIVERY_SAVEPOINT}`));
  try {
    const result = await consumer.handler(
      {
        tx: withOutboxCausation(tx, event.causation_id),
        clock,
        createId,
        ...(args.objectStore === undefined
          ? {}
          : { objectStore: args.objectStore }),
      },
      payload
    );
    await markProcessed(tx, claim, clock);
    return {
      ok: true,
      parked: false,
      notifyUserIds: result?.notifyUserIds ?? [],
      ...(result?.afterCommit === undefined
        ? {}
        : { afterCommit: result.afterCommit }),
    };
  } catch (error: unknown) {
    if (isTransientConflict(error)) throw error;
    await transaction.run(raw(`ROLLBACK TO SAVEPOINT ${DELIVERY_SAVEPOINT}`));
    const message = error instanceof Error ? error.message : String(error);
    const parked = await failDelivery({
      tx,
      clock,
      claim,
      policy,
      error: message,
      log,
      permanent: false,
    });
    return { ok: false, parked, notifyUserIds: [], failure: message };
  }
}

async function markProcessed(
  tx: SqlTx,
  claim: ClaimRow,
  clock: Clock
): Promise<void> {
  const nowIso = new Date(clock.now()).toISOString();
  await tx.run(sql`
    UPDATE outbox_deliveries
       SET processed_at = ${nowIso},
           claimed_until = ${null},
           last_error = ${null}
     WHERE event_id = ${claim.event_id}
       AND consumer_id = ${claim.consumer_id}
  `);
}

export const EXHAUSTED_DELIVERY_RETRY_INTERVAL_MS = 60 * 60_000;

const UNREADABLE_DELIVERY_SET_ASIDE_MS = 365 * 24 * 60 * 60_000;

async function failDelivery(args: {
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
