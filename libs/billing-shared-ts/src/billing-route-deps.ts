import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { Context } from 'hono';

export type BillingNotify = (
  accountId: string,
  label: string,
  tables: readonly string[]
) => Promise<void>;

export type BillingRouteDeps = {
  readonly getSqlClient: () => SqlClient;
  readonly billing: MembershipProviders | null;
  readonly createId: CreateId;
  readonly clock: Clock;
  readonly log: Logger;
  readonly notifyUser: BillingNotify;
};

export function billingNotConfigured(c: Context): Response {
  return c.json({ error: 'Billing is not configured' }, 503);
}
