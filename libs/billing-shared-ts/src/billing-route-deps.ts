import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { Context } from 'hono';

export type BillingAuthContext = {
  readonly accountId: string;
  readonly deviceId: string;
};

export type BillingRequireAuth = (
  sql: SqlClient,
  request: Request
) => Promise<BillingAuthContext>;

export type BillingNotify = (
  accountId: string,
  label: string,
  tables: readonly string[]
) => Promise<void>;

export type BillingRouteDeps = {
  readonly getSqlClient: () => SqlClient;
  readonly billing: MembershipProviders | null;
  readonly requireAuth: BillingRequireAuth;
  readonly createId: CreateId;
  readonly clock: Clock;
  readonly log: Logger;
  readonly notifyUser: BillingNotify;
};

export function billingNotConfigured(c: Context): Response {
  return c.json({ error: 'Billing is not configured' }, 503);
}

export type BillingProviderOperation = 'checkout' | 'portal';

export function billingProviderUnavailable(
  c: Context,
  log: Logger,
  failure: {
    readonly provider: string;
    readonly operation: BillingProviderOperation;
    readonly error: unknown;
  }
): Response {
  log.error('billing provider unavailable', {
    provider: failure.provider,
    operation: failure.operation,
    errorType:
      failure.error instanceof Error
        ? failure.error.name
        : typeof failure.error,
  });
  return c.json(
    { error: 'Billing provider unavailable', code: 'provider_unavailable' },
    503
  );
}
