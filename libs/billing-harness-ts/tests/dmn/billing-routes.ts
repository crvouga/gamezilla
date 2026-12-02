import type { ApiRequestAsyncStore } from '@libs/app-root-shared-ts/request-scope';
import { apiRequestAsyncLocalStorage } from '@libs/app-root-shared-ts/request-scope';
import { AuthClaimAttr } from '@libs/auth-shared-ts/auth-context';
import { billingCustomerLinkProvider } from '@libs/auth-shared-ts/external-account-providers';
import { ExternalAccountRepository } from '@libs/auth-shared-ts/external-account-repository';
import { SessionAuth } from '@libs/auth-shared-ts/session-middleware';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { UnauthorizedError } from '@libs/auth-shared-ts/unauthorized-error';
import { createBillingSubApp } from '@libs/billing-server-ts/sub-server';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { paymentsOfferedOf } from '@libs/permissions-shared-ts/people';
import type {
  ServerCase,
  ServerOperation,
} from '@libs/permissions-shared-ts/server';
import { OperationRefused } from '@libs/permissions-shared-ts/server';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import { Hono } from 'hono';

export const BILLING_ROUTE_TABLES = [
  ...BILLING_TABLES,
  ...AUTH_TABLES,
  ...OUTBOX_TABLES,
];

const PROVIDER = 'conformance';

const REFUSED = new Set([401, 404, 409, 503]);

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

function providersFor(c: ServerCase): MembershipProviders | null {
  return paymentsOfferedOf(c.input)
    ? createMembershipProviders({ all: [stubProvider], checkout: PROVIDER })
    : null;
}

function unusedMember(member: string): never {
  throw new Error(`${member} is outside this fixture`);
}

function unusedAuthServer(): ConstructorParameters<typeof SessionAuth>[0] {
  return {
    provider: PROVIDER,
    verifySessionToken: () => unusedMember('authServer.verifySessionToken'),
    getUser: () => unusedMember('authServer.getUser'),
    deleteUser: () => unusedMember('authServer.deleteUser'),
  };
}

class ClaimsSessionAuth extends SessionAuth {
  constructor(
    private readonly claims: Readonly<Record<string, unknown>>,
    time: ConstructorParameters<typeof SessionAuth>[1]
  ) {
    super(unusedAuthServer(), time);
  }

  override resolveAuthContext(): Promise<Readonly<Record<string, unknown>>> {
    return Promise.resolve(this.claims);
  }
}

function sessionFor(c: ServerCase): SessionAuth {
  const claims = {
    ...AuthClaimAttr.deviceId(c.env.deviceId),
    ...AuthClaimAttr.accountId(c.env.accountId ?? c.env.actorId),
    ...AuthClaimAttr.myId(c.env.actorId),
    ...AuthClaimAttr.isAnon(c.env.isAnon),
  };
  return new ClaimsSessionAuth(claims, {
    clock: { now: () => c.nowMs },
    createId: c.env.createId,
  });
}

function unusedObjectStore(): ApiRequestAsyncStore['objectStore'] {
  return {
    get: () => unusedMember('objectStore.get'),
    put: () => unusedMember('objectStore.put'),
    head: () => unusedMember('objectStore.head'),
    delete: () => unusedMember('objectStore.delete'),
    deleteMany: () => unusedMember('objectStore.deleteMany'),
    getUri: () => unusedMember('objectStore.getUri'),
    listKeys: () => unusedMember('objectStore.listKeys'),
    withPrefix: () => unusedMember('objectStore.withPrefix'),
  };
}

function unusedKv(): ApiRequestAsyncStore['kv'] {
  return {
    get: () => unusedMember('kv.get'),
    put: () => unusedMember('kv.put'),
    zap: () => unusedMember('kv.zap'),
    tx: () => unusedMember('kv.tx'),
  };
}

function unusedSecretStore(): ApiRequestAsyncStore['secretStore'] {
  return {
    getRequired: () => unusedMember('secretStore.getRequired'),
    getOptional: () => unusedMember('secretStore.getOptional'),
    getRequiredMany: () => unusedMember('secretStore.getRequiredMany'),
    getOptionalMany: () => unusedMember('secretStore.getOptionalMany'),
    setSecret: () => unusedMember('secretStore.setSecret'),
  };
}

function requestStore(c: ServerCase): ApiRequestAsyncStore {
  return {
    sqlClient: c.db,
    objectStore: unusedObjectStore(),
    sessionAuth: sessionFor(c),
    kv: unusedKv(),
    secretStore: unusedSecretStore(),
    clock: { now: () => c.nowMs },
    timers: {
      setTimeout: () => unusedMember('timers.setTimeout'),
      clearTimeout: () => unusedMember('timers.clearTimeout'),
      setInterval: () => unusedMember('timers.setInterval'),
      clearInterval: () => unusedMember('timers.clearInterval'),
    },
    http: { fetch: () => unusedMember('http.fetch') },
    createId: c.env.createId,
  };
}

function billingApp(c: ServerCase): Hono {
  return new Hono()
    .route(
      '/',
      createBillingSubApp(providersFor(c), () => c.nowMs, c.env.createId)
    )
    .onError((error, context) => {
      if (error instanceof UnauthorizedError) {
        return context.json({ error: error.message }, 401);
      }
      throw error;
    });
}

function postRoute(path: string): ServerOperation {
  return async (c) => {
    const response = await apiRequestAsyncLocalStorage.run(
      requestStore(c),
      () =>
        billingApp(c).request(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ returnUrl: 'https://app.test/more/billing' }),
        })
    );
    if (response.ok) return;
    if (REFUSED.has(response.status)) {
      throw new OperationRefused(`${path} answered ${String(response.status)}`);
    }
    throw new Error(`${path} failed with ${String(response.status)}`);
  };
}

export const subscribe = postRoute('/billing/checkout');

export const openBillingPortal = postRoute('/billing/portal');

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
