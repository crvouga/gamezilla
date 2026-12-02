import { billingCustomerLinkProvider } from '@libs/auth-shared-ts/external-account-providers';
import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { checkoutExecutor } from '@libs/billing-server-ts/checkout-executor';
import { portalExecutor } from '@libs/billing-server-ts/portal-executor';
import {
  openBillingPortal as openPortalMutation,
  startCheckout,
} from '@libs/billing-shared-ts/billing-operations';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { paymentsOfferedOf } from '@libs/permissions-shared-ts/people';
import type {
  ServerCase,
  ServerOperation,
} from '@libs/permissions-shared-ts/server';
import {
  authorizeOperation,
  OperationRefused,
} from '@libs/permissions-shared-ts/server';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import { OperationFault } from '@pkgs/sync-engine-server-ts/operation-errors';

export const BILLING_ROUTE_TABLES = [
  ...BILLING_TABLES,
  ...AUTH_TABLES,
  ...OUTBOX_TABLES,
];

const PROVIDER = 'conformance';

const stubProvider: MembershipBilling = {
  provider: PROVIDER,
  cancelMembership: () =>
    Promise.reject(new Error('cancellation is outside this fixture')),
  closeCheckouts: async () => null,
  readLiveMembership: async () => null,
  readPayments: () => Promise.resolve([]),
  refundPayment: () =>
    Promise.reject(new Error('refund is outside this fixture')),
  startCheckout: (input) =>
    Promise.resolve({
      kind: 'checkout',
      customerId: input.customerId ?? 'customer-new',
      url: 'https://pay.test/checkout',
    }),
  openPortal: () => Promise.resolve({ url: 'https://pay.test/portal' }),
  readCallback: () => Promise.resolve({ kind: 'ignored' }),
  readMembership: () => Promise.resolve(null),
  listMemberships: async () => ({ memberships: [], cursor: null }),
  readPaidCheckout: () => Promise.resolve(null),
};

function paymentsOffered(c: ServerCase): boolean {
  return paymentsOfferedOf(c.input);
}

function billingOperation(
  mutation: { readonly name: string },
  executorOf: typeof checkoutExecutor | typeof portalExecutor
): ServerOperation {
  return async (c) => {
    if (!paymentsOffered(c))
      throw new OperationRefused('billing is not configured');
    const executor = executorOf({
      billing: createMembershipProviders({
        all: [stubProvider],
        checkout: PROVIDER,
      }),
      notifier: () => () => Promise.resolve(),
    });
    const env = {
      actorId: c.env.actorId,
      deviceId: c.env.deviceId,
      accountId: c.env.accountId,
      isAnon: c.env.isAnon,
      now: () => new Date(c.nowMs),
    };
    const args = { returnUrl: 'https://app.test/more/billing' };
    await authorizeOperation(mutation.name)(c);
    await executor.authorize?.({ db: c.db, env }, args);
    try {
      await executor.execute(
        {
          db: c.db,
          sql: c.db,
          blobs: {
            open: () => Promise.reject(new Error('no blobs')),
            bytes: () => Promise.reject(new Error('no blobs')),
          },
          env,
          operation: {
            id: 'conformance',
            attempt: 1,
            idempotencyKey: 'conformance',
            step: (key, effect) => effect.run(`conformance:${key}`),
          },
        },
        args
      );
    } catch (error) {
      if (error instanceof OperationFault && error.failure.kind === 'rejected')
        throw new OperationRefused(error.failure.code);
      throw error;
    }
  };
}

export const subscribe = billingOperation(startCheckout, checkoutExecutor);

export const openBillingPortal = billingOperation(
  openPortalMutation,
  portalExecutor
);

export async function seedBillingCustomer(c: ServerCase): Promise<void> {
  if (c.env.isAnon || c.env.accountId === null) return;
  await new ExternalAccountRepository(c.db).insertExternalAccountOrGet({
    userId: c.env.accountId,
    provider: billingCustomerLinkProvider(PROVIDER),
    externalId: 'customer-existing',
    now: () => c.nowMs,
    createId: c.env.createId,
  });
}
