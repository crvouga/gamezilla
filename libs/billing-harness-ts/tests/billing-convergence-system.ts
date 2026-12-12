import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { BillingApp } from '@libs/billing-server-ts/billing-app';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type {
  BillingProviderStorage,
  HarnessBillingProvider,
  HarnessBillingProviders,
} from '@libs/harness-ts/billing';
import {
  harnessMembershipBilling,
  openHarnessBillingProviders,
} from '@libs/harness-ts/billing';
import { createHarnessNet } from '@libs/harness-ts/net';
import { HARNESS_NOTIFICATION_CHANNELS } from '@libs/harness-ts/notification-channels';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createStripeMembershipBilling } from '@pkgs/billing-stripe-server-ts/stripe-membership';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import type { NotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import { createNotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplMockingbirdSqlite } from '@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite';
import { syncEngineExternalEvents } from '@pkgs/sync-engine-shared-ts/tables';
import { Hono } from 'hono';
import {
  appReconciles,
  billingStep,
  providerRecovers,
  useNotificationPolicy,
} from './billing-convergence-steps';
import { type BillingWorld, MEMBER_ACCOUNT } from './billing-world';
import { billingOperations } from './billing-world-operations';
import { clientConfigFixture, enableBilling } from './client-config-fixture';

const APP_SERVER = 'server-a';

type Settle = () => Promise<void>;

const settlers = new WeakMap<Session, Settle>();

const PUMP_TURN_LIMIT = 1_000_000;

async function pumpTurn(
  session: Session,
  settle: Settle,
  end: number
): Promise<boolean> {
  const scheduler = session.scheduler.underlying;
  await scheduler.runFor(0);
  await settle();
  const now = scheduler.clock.now();
  const next = scheduler.nextDueAt();
  if (next === null || next === undefined || next > end) return true;
  await scheduler.runFor(Math.max(0, next - now));
  return false;
}

async function pumpUntilQuiet(
  session: Session,
  settle: Settle,
  end: number
): Promise<void> {
  for (let turn = 0; turn < PUMP_TURN_LIMIT; turn++) {
    if (await pumpTurn(session, settle, end)) return;
  }
  throw new Error(
    `billing world: virtual time did not settle within ${String(PUMP_TURN_LIMIT)} turns`
  );
}

async function pump(session: Session, ms: number): Promise<void> {
  const scheduler = session.scheduler.underlying;
  const settle = settlers.get(session) ?? (() => Promise.resolve());
  const end = scheduler.clock.now() + Math.max(0, ms);
  await pumpUntilQuiet(session, settle, end);
  const left = end - scheduler.clock.now();
  if (left > 0) await scheduler.runFor(left);
}

async function openDatabase(): Promise<SqlClient> {
  const db = SqlClientImplMockingbirdSqlite.open();
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([
      ...AUTH_TABLES,
      ...BILLING_TABLES,
      ...OUTBOX_TABLES,
      syncEngineExternalEvents,
      clientConfigFixture,
    ])
  );
  await enableBilling(db);
  return db;
}

function worldBilling(world: {
  readonly session: Session;
  readonly providers: HarnessBillingProviders;
}): MembershipProviders {
  const billing = harnessMembershipBilling({
    billing: world.providers,
    net: createHarnessNet(),
    from: APP_SERVER,
    clock: world.session.ports.clock,
  });
  if (billing === null) throw new Error('billing world: no provider');
  return billing;
}

function notifierOf(world: {
  readonly notifications: NotificationGate;
  readonly pushes: string[];
}) {
  return (accountId: string): Promise<void> =>
    world.notifications.notify(
      HARNESS_NOTIFICATION_CHANNELS.serverPush,
      (route) => {
        if (route === 'configured') world.pushes.push(accountId);
      }
    );
}

function routesOf(world: {
  readonly session: Session;
  readonly db: SqlClient;
  readonly notifications: NotificationGate;
  readonly providers: HarnessBillingProviders;
  readonly pushes: string[];
}): Hono {
  const routes = new BillingApp({
    getSqlClient: () => world.db,
    billing: worldBilling(world),
    createId: world.session.ports.createId,
    clock: world.session.ports.clock,
    log: createNoopLogger(),
    notifyUser: notifierOf(world),
  }).build();
  return new Hono().route('/api', routes);
}

function operationsOf(world: {
  readonly session: Session;
  readonly db: SqlClient;
  readonly notifications: NotificationGate;
  readonly providers: HarnessBillingProviders;
  readonly pushes: string[];
}): BillingWorld['operate'] {
  const notify = notifierOf(world);
  return billingOperations({
    accountId: MEMBER_ACCOUNT,
    db: world.db,
    clock: world.session.ports.clock,
    services: {
      billing: worldBilling(world),
      notifier: () => (accountId) => notify(accountId),
    },
  });
}

function observerOf(provider: HarnessBillingProvider): MembershipBilling {
  return createStripeMembershipBilling({
    provider: provider.id,
    secretKey: provider.secretKey,
    webhookSecret: provider.webhookSecret,
    offer: provider.offer,
    now: () => provider.now(),
    transport: { origin: provider.origin, fetch: provider.fetch },
  });
}

function providerStorage(session: Session): BillingProviderStorage {
  const db = new Database(':memory:');
  session.onDispose(() => db.close());
  return {
    exec: (sql) => db.run(sql),
    transaction: (fn) => db.transaction(fn)(),
    prepare: (sql) => ({
      run: (...args) => db.query(sql).run(...args),
      all: <T>(...args: SQLQueryBindings[]) =>
        db.query<T, SQLQueryBindings[]>(sql).all(...args),
      get: <T>(...args: SQLQueryBindings[]) =>
        db.query<T, SQLQueryBindings[]>(sql).get(...args) ?? undefined,
    }),
  };
}

async function openBillingWorld(session: Session): Promise<BillingWorld> {
  const db = await openDatabase();
  const notifications = createNotificationGate({
    timers: session.ports.timers,
  });
  const pushes: string[] = [];
  const lifetime = { open: true };
  const toApi = () => (input: RequestInfo | URL, init?: RequestInit) =>
    lifetime.open
      ? Promise.resolve(app.fetch(new Request(input, init)))
      : Promise.resolve(new Response(null, { status: 503 }));
  const providers = await openHarnessBillingProviders({
    openStorage: () => providerStorage(session),
    offer: PLUS_MEMBERSHIP_OFFER,
    clock: session.ports.clock,
    timers: session.ports.timers,
    toApi,
    notifications,
  });
  if (providers === null) throw new Error('billing world: no provider');
  const app = routesOf({ session, db, notifications, providers, pushes });
  const provider = providers.checkout();
  settlers.set(session, () => providers.settled());
  session.onDispose(async () => {
    lifetime.open = false;
    notifications.dispose();
    await providers.dispose();
    await db.disconnect();
  });
  return {
    session,
    db,
    notifications,
    providers,
    provider,
    observer: observerOf(provider),
    app,
    operate: operationsOf({ session, db, notifications, providers, pushes }),
    pushes,
    answers: [],
    paidSessions: [],
  };
}

export const billingConvergenceSystem = defineSystem({
  name: 'billing-convergence',
  create: (session) => openBillingWorld(session),
  runtimes: [
    defineRuntime({
      default: true,
      name: 'virtual',
      create: () =>
        virtualTimeRuntime({
          waitForIdle: (session) => pump(session, 0),
          advanceTime: (session, ms) => pump(session, ms),
        }),
    }),
  ],
  actions: [
    billingStep,
    useNotificationPolicy,
    providerRecovers,
    appReconciles,
  ],
});
