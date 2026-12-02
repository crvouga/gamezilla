import { checkoutExecutor } from '@libs/billing-server-ts/checkout-executor';
import {
  confirmReturnExecutor,
  refreshExecutor,
} from '@libs/billing-server-ts/membership-sync-executors';
import { BILLING_OPERATION_REJECTIONS } from '@libs/billing-shared-ts/billing-operations';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type {
  ExecuteCtx,
  MutationExecutor,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { OperationFault } from '@pkgs/sync-engine-server-ts/operation-errors';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';

export type BillingOperationName =
  | 'checkout'
  | 'checkout/return'
  | 'membership/refresh';

type Services = {
  readonly billing: MembershipProviders;
  readonly notifier: (
    sql: SqlClient,
    now: () => number
  ) => (
    accountId: string,
    label: string,
    tables: readonly string[]
  ) => Promise<void>;
};

type Operations = {
  readonly accountId: string;
  readonly db: SqlClient;
  readonly clock: Clock;
  readonly services: Services;
};

const REFUSED = 409;
const UNAVAILABLE = 503;

function statusOf(error: unknown): number {
  if (error instanceof OperationFault) {
    if (error.failure.kind === 'rejected')
      return error.failure.code ===
        BILLING_OPERATION_REJECTIONS.providerUnavailable
        ? UNAVAILABLE
        : REFUSED;
    return UNAVAILABLE;
  }
  if (error instanceof MutationError) return REFUSED;
  throw error;
}

function executorFor(
  name: BillingOperationName,
  services: Services
): MutationExecutor<unknown, unknown> {
  if (name === 'checkout') return checkoutExecutor(services) as never;
  if (name === 'checkout/return')
    return confirmReturnExecutor(services) as never;
  return refreshExecutor(services) as never;
}

export function billingOperations(operations: Operations) {
  const { accountId, db, clock, services } = operations;
  let run = 0;
  return async (name: BillingOperationName, args: unknown): Promise<number> => {
    run += 1;
    const executor = executorFor(name, services);
    const env = {
      actorId: accountId,
      deviceId: 'device',
      accountId,
      isAnon: false,
      now: () => new Date(clock.now()),
    };
    const ctx: ExecuteCtx = {
      db,
      sql: db,
      env,
      blobs: {
        open: () => Promise.reject(new Error('no blobs')),
        bytes: () => Promise.reject(new Error('no blobs')),
      },
      operation: {
        id: `operation-${String(run)}`,
        attempt: 1,
        idempotencyKey: `operation-${String(run)}`,
        step: (key: string, effect: { run: (k: string) => Promise<unknown> }) =>
          effect.run(`operation-${String(run)}:${key}`),
      },
    } as unknown as ExecuteCtx;
    try {
      await executor.authorize?.({ db, env } as never, args);
      await executor.execute(ctx, args);
      return 200;
    } catch (error) {
      return statusOf(error);
    }
  };
}
