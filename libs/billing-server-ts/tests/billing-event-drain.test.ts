import { afterEach, expect, test } from 'bun:test';
import type { MembershipChange } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  processExternalEvents,
  recordExternalEvent,
} from '@pkgs/sync-engine-server-ts/external-events';
import { billingEventHandler } from '../src/billing-event-handler';
import { openBillingDb } from './billing-db';
import {
  linkCustomer,
  membershipStatuses,
  stubProvider,
} from './stub-provider';

const NOW = 1_800_000_000_000;

const CHANGE: MembershipChange = {
  provider: 'stub',
  customerId: 'cus_1',
  subscriptionId: 'sub_1',
  offerPriceKey: 'subscription_monthly',
  membership: {
    status: 'active',
    periodEndMs: NOW + 1000,
    endsAtPeriodEnd: false,
  },
};

let db: SqlClient | undefined;

afterEach(async () => {
  await db?.disconnect();
  db = undefined;
});

async function world() {
  db = await openBillingDb();
  let now = NOW;
  let ids = 0;
  const notified: string[] = [];
  const provider = stubProvider({
    readMembership: async () =>
      ({ ...CHANGE, membership: CHANGE.membership }) as never,
  });
  const deps = {
    getSqlClient: () => db!,
    billing: createMembershipProviders({ all: [provider], checkout: 'stub' }),
    createId: () => `id-${String(++ids)}` as never,
    clock: { now: () => now },
    log: createNoopLogger(),
    notifyUser: async (accountId: string) => {
      notified.push(accountId);
    },
  };
  const eventDeps = { db: db, now: () => now, createId: deps.createId };
  return {
    db,
    notified,
    advance: (ms: number) => {
      now += ms;
    },
    record: (eventId: string) =>
      recordExternalEvent(eventDeps, {
        source: 'billing:stub',
        eventId,
        orderKey: null,
        payload: JSON.stringify({
          change: { kind: 'membership', ...CHANGE },
          readAtMs: NOW,
        }),
      }),
    drain: () =>
      processExternalEvents(
        eventDeps,
        'billing:stub',
        billingEventHandler(deps)
      ),
  };
}

test('an event that arrives before its customer is linked waits and applies once the link exists', async () => {
  const w = await world();
  expect(await w.record('evt_1')).toBe('recorded');
  expect((await w.drain()).processed).toBe(0);
  expect(await membershipStatuses(w.db, 'acc_1')).toEqual([]);
  await linkCustomer(w.db, 'stub', 'cus_1');
  expect((await w.drain()).processed).toBe(0);
  w.advance(61_000);
  expect((await w.drain()).processed).toBe(1);
  expect(await membershipStatuses(w.db, 'acc_1')).toEqual(['active']);
  expect(w.notified).toEqual(['acc_1']);
});

test('a duplicate delivery is recorded once and applied once', async () => {
  const w = await world();
  await linkCustomer(w.db, 'stub', 'cus_1');
  expect(await w.record('evt_1')).toBe('recorded');
  expect(await w.record('evt_1')).toBe('duplicate');
  await w.drain();
  await w.drain();
  expect(w.notified).toEqual(['acc_1']);
  expect(
    await w.db.query(
      sql<{ status: string }>`SELECT status FROM sync_engine_external_events`
    )
  ).toEqual([{ status: 'processed' }]);
});

test('events delivered out of order converge on the provider current state', async () => {
  const w = await world();
  await linkCustomer(w.db, 'stub', 'cus_1');
  const stale = {
    kind: 'membership',
    ...CHANGE,
    membership: { ...CHANGE.membership, status: 'ended' },
  };
  await recordExternalEvent(
    { db: w.db, now: () => NOW, createId: (() => 'ev-stale') as never },
    {
      source: 'billing:stub',
      eventId: 'evt_stale',
      orderKey: null,
      payload: JSON.stringify({ change: stale, readAtMs: NOW - 1000 }),
    }
  );
  await w.record('evt_current');
  await w.drain();
  expect(await membershipStatuses(w.db, 'acc_1')).toEqual(['active']);
});
