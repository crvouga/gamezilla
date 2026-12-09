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
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { withOutboxCausation } from './causation';
import type { OutboxConsumerRegistry } from './define-consumer';
import { resolveRetryPolicy } from './define-consumer';
import {
  type ClaimRow,
  leaseDueDeliveries,
  lockDeliveryClaim,
  markDeliveryProcessed,
  releaseLeases,
} from './delivery-claim';
import { findMissingDeliveries, insertDeliveries } from './ensure-deliveries';
import {
  EXHAUSTED_DELIVERY_RETRY_INTERVAL_MS,
  failDelivery,
  loadOutboxEvent,
  type PendingEventRow,
  parseEventPayload,
  prepareClaimOutsideTx,
  rescheduleConflict,
  runPostCommitObservers,
} from './reschedule-conflict';
import type {
  OutboxAfterCommit,
  OutboxConsumerDef,
  OutboxPreparedHandler,
  OutboxRetryPolicy,
} from './types';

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
  if (
    deps.causationIds?.length === 0 ||
    deps.eventIds?.length === 0 ||
    deps.registry.all().length === 0
  )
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
    try {
      const result = await deliverClaim({
        deps,
        claim,
        log,
        observe,
        notifyUserIds,
      });
      processed += result.processed;
      exhausted += result.exhausted;
    } catch (error) {
      await releaseLeases(deps.db, claims.slice(index)).catch(() => undefined);
      throw error;
    }
  }

  return { processed, exhausted, notifyUserIds: [...notifyUserIds].sort() };
}

async function deliverClaim(args: {
  readonly deps: DrainOutboxDeps;
  readonly claim: ClaimRow;
  readonly log: ReturnType<typeof createLogger>;
  readonly observe: ObserveOutboxPhase;
  readonly notifyUserIds: Set<string>;
}): Promise<{ processed: number; exhausted: number }> {
  const { deps, claim, log, observe, notifyUserIds } = args;
  const deliveryUsers = new Set<string>();
  const afterCommit: OutboxAfterCommit[] = [];
  const result = await observe('outbox-commit', () =>
    commitClaim({ deps, claim, log, notifyUserIds: deliveryUsers, afterCommit })
  );
  for (const id of deliveryUsers) notifyUserIds.add(id);
  await deps.afterDelivery?.({
    ...result,
    notifyUserIds: [...deliveryUsers].sort(),
  });
  await runPostCommitObservers(afterCommit, deps.db, log, claim.consumer_id);
  return result;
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

type ClaimCommitArgs = {
  readonly deps: DrainOutboxDeps;
  readonly claim: ClaimRow;
  readonly log: ReturnType<typeof createLogger>;
  readonly notifyUserIds: Set<string>;
  readonly afterCommit: OutboxAfterCommit[];
};

function startDeliveryTimer(
  deps: DrainOutboxDeps,
  claim: ClaimRow
): (success: boolean) => void {
  return (
    deps.measureDelivery?.({
      consumerId: claim.consumer_id,
      attempt: claim.attempts + 1,
      eligibleAtMs: new Date(claim.available_at).getTime(),
    }) ?? (() => undefined)
  );
}

async function recoverClaimConflict(
  args: ClaimCommitArgs,
  finish: (success: boolean) => void,
  error: unknown
): Promise<{ processed: number; exhausted: number }> {
  finish(false);
  if (!isTransientConflict(error)) throw error;
  await rescheduleConflict(args.deps, args.claim, error);
  args.notifyUserIds.clear();
  args.afterCommit.length = 0;
  return { processed: 0, exhausted: 0 };
}

async function commitLockedTx(
  args: ClaimCommitArgs,
  onLocked: () => void,
  extra: Pick<ProcessClaimsArgs, 'preparedHandler' | 'preloadedEvent'> = {}
): Promise<{ processed: number; exhausted: number }> {
  return args.deps.db.transaction(async (tx) => {
    const nowIso = new Date(args.deps.clock.now()).toISOString();
    if (!(await lockDeliveryClaim(tx, args.claim, nowIso))) {
      return { processed: 0, exhausted: 0 };
    }
    onLocked();
    return processClaims({ ...args, ...extra, tx, claims: [args.claim] });
  });
}

async function commitUnpreparedClaim(
  args: ClaimCommitArgs
): Promise<{ processed: number; exhausted: number }> {
  let finish = (_success: boolean): void => undefined;
  try {
    const result = await commitLockedTx(args, () => {
      finish = startDeliveryTimer(args.deps, args.claim);
    });
    finish(result.processed > 0);
    return result;
  } catch (error) {
    return recoverClaimConflict(args, finish, error);
  }
}

async function commitPreparedClaim(
  args: ClaimCommitArgs,
  consumer: OutboxConsumerDef
): Promise<{ processed: number; exhausted: number }> {
  const { deps, claim, log } = args;
  let finish = (_success: boolean): void => undefined;
  try {
    const prepared = await prepareClaimOutsideTx({
      db: deps.db,
      clock: deps.clock,
      createId: deps.createId,
      ...(deps.objectStore === undefined
        ? {}
        : { objectStore: deps.objectStore }),
      consumer,
      claim,
      log,
      onReady: () => {
        finish = startDeliveryTimer(deps, claim);
      },
    });
    if (prepared.kind === 'done') {
      finish(false);
      return prepared.result;
    }
    const result = await commitLockedTx(args, () => undefined, {
      preparedHandler: prepared.runBound,
      preloadedEvent: prepared.event,
    });
    finish(result.processed > 0);
    return result;
  } catch (error) {
    return recoverClaimConflict(args, finish, error);
  }
}

async function commitClaim(
  args: ClaimCommitArgs
): Promise<{ processed: number; exhausted: number }> {
  const consumer = args.deps.registry.get(args.claim.consumer_id);
  if (consumer?.prepareAndBind !== undefined) {
    return commitPreparedClaim(args, consumer);
  }
  return commitUnpreparedClaim(args);
}

type ProcessClaimsArgs = {
  deps: DrainOutboxDeps;
  tx: SqlTx;
  claims: readonly ClaimRow[];
  log: ReturnType<typeof createLogger>;
  notifyUserIds: Set<string>;
  readonly afterCommit: OutboxAfterCommit[];
  preparedHandler?: OutboxPreparedHandler;
  preloadedEvent?: PendingEventRow;
};

type ClaimOutcome = {
  readonly processed: number;
  readonly exhausted: number;
  readonly notifyUserIds: readonly string[];
  readonly afterCommit?: OutboxAfterCommit;
};

function buildDeliveryContext(
  args: ProcessClaimsArgs,
  consumer: OutboxConsumerDef,
  event: PendingEventRow,
  claim: ClaimRow
) {
  const { deps, tx, log, preparedHandler } = args;
  const wrappedTx =
    deps.wrapConsumerTx === undefined ? tx : deps.wrapConsumerTx(tx, consumer);
  return {
    tx: wrappedTx,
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
    ...(preparedHandler === undefined ? {} : { preparedHandler }),
  };
}

async function processSingleClaim(
  args: ProcessClaimsArgs,
  claim: ClaimRow
): Promise<ClaimOutcome> {
  const { deps, tx, log } = args;
  const consumer = deps.registry.get(claim.consumer_id);
  if (consumer === undefined) {
    log.warn('missing consumer for delivery', {
      consumerId: claim.consumer_id,
      eventId: claim.event_id,
    });
    return { processed: 0, exhausted: 0, notifyUserIds: [] };
  }
  const event =
    args.preloadedEvent?.id === claim.event_id
      ? args.preloadedEvent
      : await loadOutboxEvent(tx, claim.event_id);
  if (event === null) {
    await markDeliveryProcessed(tx, claim, deps.clock);
    return { processed: 1, exhausted: 0, notifyUserIds: [] };
  }
  const result = await observeDelivery(
    buildDeliveryContext(args, consumer, event, claim),
    deps.observeDelivery
  );
  if (result.ok) {
    return {
      processed: 1,
      exhausted: 0,
      notifyUserIds: result.notifyUserIds,
      ...(result.afterCommit === undefined
        ? {}
        : { afterCommit: result.afterCommit }),
    };
  }
  return { processed: 0, exhausted: result.parked ? 1 : 0, notifyUserIds: [] };
}

async function processClaims(
  args: ProcessClaimsArgs
): Promise<{ processed: number; exhausted: number }> {
  let count = 0;
  let exhausted = 0;
  for (const claim of args.claims) {
    const outcome = await processSingleClaim(args, claim);
    count += outcome.processed;
    exhausted += outcome.exhausted;
    addNotifyUserIds(args.notifyUserIds, outcome.notifyUserIds);
    if (outcome.afterCommit !== undefined) {
      args.afterCommit.push(outcome.afterCommit);
    }
  }
  return { processed: count, exhausted };
}

function addNotifyUserIds(target: Set<string>, ids: readonly string[]): void {
  for (const id of ids) {
    if (id.length > 0) target.add(id);
  }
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
  readonly preparedHandler?: OutboxPreparedHandler;
};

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
    const consumerCtx = {
      tx: withOutboxCausation(tx, event.causation_id),
      clock,
      createId,
      ...(args.objectStore === undefined
        ? {}
        : { objectStore: args.objectStore }),
    };
    const result =
      args.preparedHandler !== undefined
        ? await args.preparedHandler(consumerCtx)
        : await consumer.handler(consumerCtx, payload);
    await markDeliveryProcessed(tx, claim, clock);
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

export { EXHAUSTED_DELIVERY_RETRY_INTERVAL_MS };
