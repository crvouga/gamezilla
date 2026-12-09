import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { isTransientConflict } from '@pkgs/sql-client-root-shared-ts/transient-conflict';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { withOutboxCausation } from './causation';
import { resolveRetryPolicy } from './define-consumer';
import { type ClaimRow, markDeliveryProcessed } from './delivery-claim';
import {
  failDelivery,
  type PendingEventRow,
  parseEventPayload,
} from './reschedule-conflict';
import type {
  OutboxAfterCommit,
  OutboxConsumerDef,
  OutboxPreparedHandler,
  OutboxRetryPolicy,
} from './types';

export type DeliveryResult = {
  readonly ok: boolean;
  readonly parked: boolean;
  readonly notifyUserIds: readonly string[];
  readonly afterCommit?: OutboxAfterCommit;
  readonly failure?: string;
};

export type DeliveryArgs = {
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

const DELIVERY_SAVEPOINT = 'outbox_delivery';

export async function runDelivery(args: DeliveryArgs): Promise<DeliveryResult> {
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
  let savepointFailed = false;
  let savepointError: unknown;
  const savepoint = transaction
    .run(raw(`SAVEPOINT ${DELIVERY_SAVEPOINT}`))
    .catch((error: unknown) => {
      savepointFailed = true;
      savepointError = error;
    });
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
    await savepoint;
    if (savepointFailed) throw savepointError;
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
    await savepoint;
    if (savepointFailed) throw savepointError;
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
