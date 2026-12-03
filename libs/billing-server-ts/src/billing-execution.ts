import { BILLING_OPERATION_REJECTIONS } from '@libs/billing-shared-ts/billing-operations';
import type {
  BillingNotify,
  BillingRouteDeps,
} from '@libs/billing-shared-ts/billing-route-deps';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type {
  ExecuteCtx,
  OperationHandle,
  StepEffect,
} from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import {
  OperationFault,
  rejectOperation,
} from '@pkgs/sync-engine-server-ts/operation-errors';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';

export type BillingServices = {
  readonly billing: MembershipProviders | null;
  readonly notifier: (sql: SqlClient, now: () => number) => BillingNotify;
};

export type BillingRun = {
  readonly deps: BillingRouteDeps;
  readonly accountId: string;
  readonly providers: MembershipProviders;
  readonly operation: OperationHandle;
};

const REFUSALS = BILLING_OPERATION_REJECTIONS;

export function refuse(
  code: (typeof REFUSALS)[keyof typeof REFUSALS],
  message: string
): OperationFault {
  return rejectOperation(code, message);
}

export function requireBillingAccount(
  services: BillingServices,
  env: { readonly accountId: string | null }
): string {
  if (services.billing === null)
    throw new MutationError(
      REFUSALS.notConfigured,
      'Billing is not configured.'
    );
  if (env.accountId === null)
    throw new MutationError(
      REFUSALS.accountRequired,
      'An account is required.'
    );
  return env.accountId;
}

function sequentialIds(operationId: string): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${operationId}:${String(next)}`;
  };
}

export function billingRun(
  services: BillingServices,
  ctx: ExecuteCtx
): BillingRun {
  const accountId = requireBillingAccount(services, ctx.env);
  const providers = services.billing;
  if (providers === null)
    throw refuse(REFUSALS.notConfigured, 'Billing is not configured.');
  const now = (): number => ctx.env.now().getTime();
  const clock = { now };
  return {
    accountId,
    providers,
    operation: ctx.operation,
    deps: {
      getSqlClient: () => ctx.sql,
      billing: providers,
      createId: sequentialIds(ctx.operation.id),
      clock,
      log: createLogger({ name: 'billing', now }),
      notifyUser: services.notifier(ctx.sql, now),
    },
  };
}

export async function atProvider<T>(
  run: BillingRun,
  failure: { readonly provider: string; readonly what: string },
  call: () => Promise<T>
): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof OperationFault) throw error;
    run.deps.log.error('billing provider unavailable', {
      provider: failure.provider,
      operation: failure.what,
      errorType: error instanceof Error ? error.name : typeof error,
    });
    throw refuse(
      REFUSALS.providerUnavailable,
      'The billing provider is unavailable.'
    );
  }
}

export function providerStep<T>(
  run: BillingRun,
  step: {
    readonly key: string;
    readonly provider: string;
    readonly result: StepEffect<T>['result'];
    readonly call: () => Promise<T>;
  }
): Promise<T> {
  return run.operation.step(step.key, {
    run: () =>
      atProvider(run, { provider: step.provider, what: step.key }, step.call),
    result: step.result,
    reconcile: () => Promise.resolve({ found: false }),
  });
}

export type Reading<T> = { readonly value: T; readonly readAtMs: number };

export function providerReading<T>(
  run: BillingRun,
  step: {
    readonly key: string;
    readonly provider: string;
    readonly result: z.ZodType<T>;
    readonly call: () => Promise<T>;
  }
): Promise<Reading<T>> {
  return providerStep<Reading<T>>(run, {
    key: step.key,
    provider: step.provider,
    result: z.object({
      value: step.result,
      readAtMs: z.number(),
    }),
    call: async () => {
      const readAtMs = run.deps.clock.now();
      return { value: await step.call(), readAtMs };
    },
  });
}
