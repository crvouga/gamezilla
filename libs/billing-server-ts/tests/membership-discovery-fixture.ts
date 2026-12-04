import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { registerCheckoutSettlement } from '@libs/billing-server-ts/checkout-settlement-consumer';
import type { DiscoveryLimits } from '@libs/billing-server-ts/membership-discovery-consumer';
import {
  DISCOVERY_LIMITS,
  registerMembershipDiscovery,
} from '@libs/billing-server-ts/membership-discovery-consumer';
import { registerMembershipRecheck } from '@libs/billing-server-ts/membership-recheck-consumer';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type {
  MembershipBilling,
  MembershipChange,
  MembershipListPage,
  MembershipListRequest,
  MembershipPayment,
  MembershipStatus,
} from '@pkgs/billing-root-shared-ts/membership';
import {
  isMembershipListed,
  isMembershipLive,
} from '@pkgs/billing-root-shared-ts/precedence';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { ensureRecurringOutboxEvents } from '@pkgs/outbox-shared-ts/recurring';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { clientConfigFixture } from './client-config-fixture';

export const DISCOVERY_NOW_MS = Date.parse('2026-12-01T00:00:00.000Z');
export const MINUTE_MS = 60_000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

export type ProviderSubscription = {
  readonly id: string;
  readonly customerId: string;
  readonly accountId: string | null;
  readonly status: MembershipStatus;
  readonly periodEndMs: number;
};

const unused = () => Promise.reject(new Error('outside this fixture'));

export class ScriptedProvider implements MembershipBilling {
  readonly provider = 'stub';
  readonly subscriptions = new Map<string, ProviderSubscription>();
  readonly reads: string[] = [];
  readonly refunded: string[] = [];
  readonly paymentReads: string[] = [];
  readonly unreadableCustomers = new Set<string>();
  payments: MembershipPayment[] = [];
  down = false;
  pause: Promise<void> = Promise.resolve();

  startCheckout = unused;
  openPortal = unused;
  cancelMembership = unused;
  closeCheckouts = unused;
  readPaidCheckout = unused;
  readCallback = unused;

  put(subscription: ProviderSubscription): void {
    this.subscriptions.set(subscription.id, subscription);
  }

  private reachable(): void {
    if (this.down) throw new Error('stub provider: 503');
  }

  private changeOf(subscription: ProviderSubscription): MembershipChange {
    return {
      provider: this.provider,
      customerId: subscription.customerId,
      subscriptionId: subscription.id,
      offerPriceKey: 'subscription_monthly',
      membership: {
        status: subscription.status,
        periodEndMs: subscription.periodEndMs,
        endsAtPeriodEnd: false,
      },
    };
  }

  async listMemberships(
    request: MembershipListRequest
  ): Promise<MembershipListPage> {
    await this.pause;
    this.reachable();
    const live = [...this.subscriptions.values()]
      .filter((subscription) =>
        isMembershipListed(
          this.changeOf(subscription).membership,
          request.endedSinceMs
        )
      )
      .filter(
        (subscription) =>
          request.customerId === null ||
          subscription.customerId === request.customerId
      )
      .filter((subscription) => subscription.id > (request.cursor ?? ''))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    const page = live.slice(0, request.limit);
    return {
      memberships: page.map((subscription) => ({
        subscriptionId: subscription.id,
        customerId: subscription.customerId,
        accountId: subscription.accountId,
        membership: this.changeOf(subscription).membership,
      })),
      cursor: live.length > page.length ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async readMembership(id: string): Promise<MembershipChange | null> {
    this.reachable();
    this.reads.push(id);
    const subscription = this.subscriptions.get(id);
    return subscription === undefined ? null : this.changeOf(subscription);
  }

  async readLiveMembership(
    customerId: string
  ): Promise<MembershipChange | null> {
    this.reachable();
    const live = [...this.subscriptions.values()].find(
      (subscription) =>
        subscription.customerId === customerId &&
        isMembershipLive(subscription.status)
    );
    return live === undefined ? null : this.changeOf(live);
  }

  async readPayments(
    customerId: string
  ): Promise<readonly MembershipPayment[]> {
    this.reachable();
    this.paymentReads.push(customerId);
    if (this.unreadableCustomers.has(customerId))
      throw new Error(`stub provider: ${customerId} unreadable`);
    return this.payments;
  }

  async refundPayment(id: string): Promise<void> {
    this.reachable();
    this.refunded.push(id);
    this.payments = this.payments.map((payment) =>
      payment.id === id
        ? { ...payment, refundedMinor: payment.amountMinor }
        : payment
    );
  }
}

export type Projection = {
  readonly account_id: string | null;
  readonly provider_subscription_id: string;
  readonly status: string;
};

function crashingClient(db: SqlClient, crashAt: { remaining: number }) {
  const crashOnce = <T>(run: () => Promise<T>): Promise<T> => {
    crashAt.remaining -= 1;
    if (crashAt.remaining === 0)
      return Promise.reject(new Error('worker crashed'));
    return run();
  };
  const client: SqlClient = {
    connect: () => db.connect(),
    disconnect: () => db.disconnect(),
    prepare: (query) => db.prepare(query),
    query: (query) => db.query(query),
    run: (query) => db.run(query),
    transaction: (fn) =>
      db.transaction((tx) =>
        fn({
          ...tx,
          query: (query) => crashOnce(() => tx.query(query)),
          run: (query) => crashOnce(() => tx.run(query)),
        })
      ),
  };
  return client;
}

function worldQueries(db: SqlClient, time: { now: number }) {
  return {
    async openAccount(accountId: string, deleted = false) {
      const at = new Date(time.now).toISOString();
      await db.run(
        sql`INSERT INTO auth_users (id, created_at, updated_at, deleted_at, is_anon, synthetic_at) VALUES (${accountId}, ${at}, ${at}, ${deleted ? at : null}, ${0}, ${null})`
      );
    },
    async linkCustomer(accountId: string, customerId: string) {
      await db.run(
        sql`INSERT INTO auth_external_accounts (id, user_id, provider, external_id) VALUES (${`billing:stub:${customerId}`}, ${accountId}, ${'billing:stub'}, ${customerId})`
      );
    },
    async projections(): Promise<readonly Projection[]> {
      return await db.query(
        sql<Projection>`SELECT account_id, provider_subscription_id, status FROM billing_subscriptions ORDER BY provider_subscription_id`
      );
    },
    async customerOwner(customerId: string): Promise<string | null> {
      const rows = await db.query(
        sql<{
          user_id: string;
        }>`SELECT user_id FROM auth_external_accounts WHERE provider = ${'billing:stub'} AND external_id = ${customerId}`
      );
      return rows[0]?.user_id ?? null;
    },
    async closeAccount(closure: {
      readonly accountId: string;
      readonly customerId: string;
      readonly subscriptionId: string;
      readonly confirmedAtMs: number;
    }) {
      await db.run(
        sql`INSERT INTO billing_account_closures (id, account_id, provider, subscription_id, customer_id, confirmed_at, cancellation_status) VALUES (${`stub:${closure.subscriptionId}`}, ${closure.accountId}, ${'stub'}, ${closure.subscriptionId}, ${closure.customerId}, ${new Date(closure.confirmedAtMs).toISOString()}, ${'complete'})`
      );
    },
    async evidence(): Promise<readonly string[]> {
      const rows = await db.query(
        sql<{
          payment_id: string;
        }>`SELECT payment_id FROM billing_payment_evidence ORDER BY payment_id`
      );
      return rows.map((row) => row.payment_id);
    },
    async progress() {
      const rows = await db.query(
        sql<{
          cursor: string | null;
          last_full_scan_at: string | null;
          retry_at: string | null;
          failures: number;
        }>`SELECT cursor, last_full_scan_at, retry_at, failures FROM billing_reconciliation_progress WHERE id = ${'stub'}`
      );
      return rows[0] ?? null;
    },
    inTransaction<T>(work: (tx: SqlTx) => Promise<T>): Promise<T> {
      return db.transaction(work);
    },
  };
}

function outboxDrivers(args: {
  readonly db: SqlClient;
  readonly clock: { readonly now: () => number };
  readonly ports: ReturnType<typeof createHarnessAdapters>;
  readonly registry: OutboxConsumerRegistry;
  readonly notified: string[];
}) {
  const { db, clock, ports, registry, notified } = args;
  const drain = async (client: SqlClient = db) => {
    const result = await drainOutbox({
      db: client,
      clock,
      createId: ports.createId,
      registry,
    });
    notified.push(...result.notifyUserIds);
    return result;
  };
  const scheduleTick = () =>
    ensureRecurringOutboxEvents(db, { clock, registry });
  const tick = async (client: SqlClient = db) => {
    await scheduleTick();
    return await drain(client);
  };
  return { drain, scheduleTick, tick };
}

async function openDiscoverySchema(): Promise<SqlClientImplBunSqlite> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([
      ...AUTH_TABLES,
      ...BILLING_TABLES,
      ...OUTBOX_TABLES,
      clientConfigFixture,
    ])
  );
  return db;
}

export async function openDiscoveryWorld(
  options: {
    readonly limits?: Partial<DiscoveryLimits>;
    readonly seed?: number;
  } = {}
) {
  const db = await openDiscoverySchema();
  const time = { now: DISCOVERY_NOW_MS };
  const clock = { now: () => time.now };
  const ports = createHarnessAdapters({ seed: options.seed ?? 5 });
  const provider = new ScriptedProvider();
  const providers = createMembershipProviders({
    all: [provider],
    checkout: provider.provider,
  });
  const registry = new OutboxConsumerRegistry();
  registerMembershipDiscovery(registry, providers, {
    ...DISCOVERY_LIMITS,
    ...options.limits,
  });
  registerCheckoutSettlement(registry, providers);
  registerMembershipRecheck(registry, providers);
  await syncOutboxSubscriptions(db, { clock, registry });
  const notified: string[] = [];
  const { drain, scheduleTick, tick } = outboxDrivers({
    db,
    clock,
    ports,
    registry,
    notified,
  });
  return {
    db,
    time,
    clock,
    provider,
    registry,
    notified,
    drain,
    scheduleTick,
    tick,
    crashingAfter: (statements: number) =>
      crashingClient(db, { remaining: statements }),
    async ticksFor(ms: number, everyMs = 5 * MINUTE_MS) {
      const end = time.now + ms;
      const ticks = Math.ceil(ms / everyMs);
      for (let index = 0; index < ticks; index++) {
        time.now = Math.min(end, time.now + everyMs);
        await tick();
      }
    },
    ...worldQueries(db, time),
  };
}

export type DiscoveryWorld = Awaited<ReturnType<typeof openDiscoveryWorld>>;
