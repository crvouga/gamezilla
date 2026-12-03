import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import type {
  HarnessBillingProvider,
  HarnessBillingProviders,
} from '@libs/harness-ts/billing';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { NotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Hono } from 'hono';
import type { BillingOperationName } from './billing-world-operations';

export const MEMBER_ACCOUNT = '11111111-1111-4111-8111-111111111777';

export type BillingWorld = {
  readonly session: Session;
  readonly db: SqlClient;
  readonly notifications: NotificationGate;
  readonly providers: HarnessBillingProviders;
  readonly provider: HarnessBillingProvider;
  readonly observer: MembershipBilling;
  readonly app: Hono;
  readonly operate: (
    name: BillingOperationName,
    args: unknown
  ) => Promise<number>;
  readonly pushes: string[];
  readonly answers: number[];
  readonly paidSessions: string[];
};

export async function customerOf(world: BillingWorld): Promise<string | null> {
  return await new CustomerLinks(world.db).customerOf(
    MEMBER_ACCOUNT,
    world.provider.id
  );
}
