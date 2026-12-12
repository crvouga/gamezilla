import { describe, expect, test } from 'bun:test';
import { MEMBERSHIP_FULL_SCAN_INTERVAL_MS } from '@libs/billing-shared-ts/membership-discovery';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import fc from 'fast-check';
import {
  DAY_MS,
  DISCOVERY_NOW_MS,
  type DiscoveryWorld,
  MINUTE_MS,
  openDiscoveryWorld,
} from './membership-discovery-fixture';

const PERIOD_END_MS = DISCOVERY_NOW_MS + 30 * DAY_MS;

const ignoreRejection = (): void => undefined;

function subscriptionIdsOf(memberships: number): string[] {
  return expectedProjections(memberships).map(
    (row) => row.provider_subscription_id
  );
}

async function paidWithoutRecord(
  w: DiscoveryWorld,
  n: number,
  how: 'linked' | 'tagged'
): Promise<void> {
  const account = `acct-${String(n)}`;
  const customer = `cus_${String(n)}`;
  await w.openAccount(account);
  if (how === 'linked') await w.linkCustomer(account, customer);
  w.provider.put({
    id: `sub_${String(n).padStart(2, '0')}`,
    customerId: customer,
    accountId: how === 'tagged' ? account : null,
    status: 'active',
    periodEndMs: PERIOD_END_MS,
  });
}

function expectedProjections(count: number) {
  return Array.from({ length: count }, (_, n) => ({
    account_id: `acct-${String(n)}`,
    provider_subscription_id: `sub_${String(n).padStart(2, '0')}`,
    status: 'active',
  }));
}

test('reconciliation samples the backlog after committing discovery', async () => {
  const w = await openDiscoveryWorld();
  let committedReads = 0;
  const db: SqlClient = {
    connect: w.db.connect.bind(w.db),
    disconnect: w.db.disconnect.bind(w.db),
    prepare: w.db.prepare.bind(w.db),
    run: w.db.run.bind(w.db),
    query: (statement) => {
      if (statement.sql.includes('COUNT(*) AS overdue')) {
        committedReads += 1;
      }
      return w.db.query(statement);
    },
    transaction: (work) =>
      w.db.transaction((tx) =>
        work({
          connect: tx.connect.bind(tx),
          disconnect: tx.disconnect.bind(tx),
          prepare: tx.prepare.bind(tx),
          run: tx.run.bind(tx),
          transaction: tx.transaction.bind(tx),
          query: (statement) => {
            if (statement.sql.includes('COUNT(*) AS overdue')) {
              throw Object.assign(new Error('serialization conflict'), {
                code: '40001',
              });
            }
            return tx.query(statement);
          },
        })
      ),
  };
  try {
    await paidWithoutRecord(w, 0, 'linked');

    await w.tick(db);

    expect(await w.projections()).toEqual(expectedProjections(1));
    expect(committedReads).toBe(1);
  } finally {
    await w.db.disconnect();
  }
});

describe('a paid membership the app never recorded', () => {
  test('is found and granted with every provider notification lost', async () => {
    // regression: billing-paid-membership-never-discovered
    const w = await openDiscoveryWorld();
    try {
      await paidWithoutRecord(w, 0, 'linked');
      await paidWithoutRecord(w, 1, 'tagged');
      expect(await w.projections()).toEqual([]);

      await w.tick();

      expect(await w.projections()).toEqual(expectedProjections(2));
      expect(await w.customerOwner('cus_1')).toBe('acct-1');
      expect([...new Set(w.notified)].sort()).toEqual(['acct-0', 'acct-1']);
      expect((await w.progress())?.cursor).toBeNull();
    } finally {
      await w.db.disconnect();
    }
  });

  test('is found after it was cancelled, while its grace still runs, and left alone once the grace is over', async () => {
    const w = await openDiscoveryWorld();
    try {
      await w.openAccount('acct-grace');
      await w.linkCustomer('acct-grace', 'cus_grace');
      await w.openAccount('acct-lapsed');
      await w.linkCustomer('acct-lapsed', 'cus_lapsed');
      w.provider.put({
        id: 'sub_grace',
        customerId: 'cus_grace',
        accountId: 'acct-grace',
        status: 'ended',
        periodEndMs: DISCOVERY_NOW_MS - 2 * DAY_MS,
      });
      w.provider.put({
        id: 'sub_lapsed',
        customerId: 'cus_lapsed',
        accountId: 'acct-lapsed',
        status: 'ended',
        periodEndMs: DISCOVERY_NOW_MS - 30 * DAY_MS,
      });

      await w.tick();

      expect(await w.projections()).toEqual([
        {
          account_id: 'acct-grace',
          provider_subscription_id: 'sub_grace',
          status: 'ended',
        },
      ]);
    } finally {
      await w.db.disconnect();
    }
  });
});

describe('a paid membership the app never recorded', () => {
  test('is never granted to an account that no longer exists', async () => {
    const w = await openDiscoveryWorld();
    try {
      await w.openAccount('acct-gone', true);
      w.provider.put({
        id: 'sub_gone',
        customerId: 'cus_gone',
        accountId: 'acct-gone',
        status: 'active',
        periodEndMs: PERIOD_END_MS,
      });
      await w.tick();
      expect(await w.projections()).toEqual([]);
      expect(await w.customerOwner('cus_gone')).toBeNull();
    } finally {
      await w.db.disconnect();
    }
  });
});

describe('a paid membership the app never recorded', () => {
  test('paid after its account was deleted is refunded, not granted', async () => {
    const w = await openDiscoveryWorld();
    try {
      await w.openAccount('acct-closed');
      await w.linkCustomer('acct-closed', 'cus_closed');
      const confirmedAt = new Date(DISCOVERY_NOW_MS - DAY_MS).toISOString();
      await w.db.run(
        sql`INSERT INTO billing_account_closures (id, account_id, provider, subscription_id, customer_id, confirmed_at, cancellation_status) VALUES (${'stub:sub_old'}, ${'acct-closed'}, ${'stub'}, ${'sub_old'}, ${'cus_closed'}, ${confirmedAt}, ${'complete'})`
      );
      w.provider.payments = [
        {
          id: 'pay_late',
          paidAtMs: DISCOVERY_NOW_MS - MINUTE_MS,
          amountMinor: 700,
          currency: 'usd',
          refundedMinor: 0,
        },
      ];
      w.provider.put({
        id: 'sub_late',
        customerId: 'cus_closed',
        accountId: 'acct-closed',
        status: 'active',
        periodEndMs: PERIOD_END_MS,
      });
      await w.tick();
      expect(w.provider.refunded).toEqual(['pay_late']);
      expect(await w.projections()).toEqual([]);
    } finally {
      await w.db.disconnect();
    }
  });

  test('ended past its grace before anyone looked grants nothing', async () => {
    const w = await openDiscoveryWorld();
    try {
      await w.openAccount('acct-r');
      await w.linkCustomer('acct-r', 'cus_r');
      w.provider.put({
        id: 'sub_r',
        customerId: 'cus_r',
        accountId: 'acct-r',
        status: 'ended',
        periodEndMs: DISCOVERY_NOW_MS - 30 * DAY_MS,
      });
      await w.tick();
      expect(await w.projections()).toEqual([]);
      expect(w.provider.reads).toEqual([]);
    } finally {
      await w.db.disconnect();
    }
  });
});

describe('a paid membership the app never recorded', () => {
  test('a stale record is corrected and a current one is left alone', async () => {
    const w = await openDiscoveryWorld();
    try {
      await paidWithoutRecord(w, 0, 'linked');
      await paidWithoutRecord(w, 1, 'linked');
      await w.tick();
      expect(w.provider.reads).toEqual(['sub_00', 'sub_01']);
      w.provider.put({
        ...present(
          w.provider.subscriptions.get('sub_01'),
          "w.provider.subscriptions.get('sub_01')"
        ),
        status: 'delinquent',
      });
      w.time.now += MEMBERSHIP_FULL_SCAN_INTERVAL_MS;
      await w.tick();
      expect(w.provider.reads).toEqual(['sub_00', 'sub_01', 'sub_01']);
      expect((await w.projections()).map((row) => row.status)).toEqual([
        'active',
        'delinquent',
      ]);
    } finally {
      await w.db.disconnect();
    }
  });
});

describe('the discovery scan', () => {
  test('converges from a crash at any point of any scan', async () => {
    await assertProperty(
      'crash mid-scan then resume converges',
      fc.asyncProperty(
        fc.integer({ min: 1, max: 7 }),
        fc.integer({ min: 1, max: 80 }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 1, max: 2 }),
        async (memberships, crashAt, pageSize, pagesPerRun) => {
          const w = await openDiscoveryWorld({
            limits: { pageSize, pagesPerRun },
          });
          try {
            for (let n = 0; n < memberships; n += 1)
              await paidWithoutRecord(w, n, n % 2 === 0 ? 'linked' : 'tagged');
            await w.scheduleTick();
            await w.drain(w.crashingAfter(crashAt)).catch(ignoreRejection);
            await w.ticksFor(60 * MINUTE_MS);
            expect(await w.projections()).toEqual(
              expectedProjections(memberships)
            );
            expect((await w.progress())?.last_full_scan_at).not.toBeNull();
            const reads = w.provider.reads.length;
            await w.ticksFor(2 * MEMBERSHIP_FULL_SCAN_INTERVAL_MS);
            expect(w.provider.reads.length).toBe(reads);
          } finally {
            await w.db.disconnect();
          }
        }
      ),
      { numRuns: 30 }
    );
  }, 15_000);
});

describe('the discovery scan', () => {
  test('two runs started together apply each membership once', async () => {
    await assertProperty(
      'concurrent runs are idempotent',
      fc.asyncProperty(
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 2, max: 4 }),
        async (memberships, runs) => {
          const w = await openDiscoveryWorld({
            limits: { pageSize: 2, pagesPerRun: 5 },
          });
          try {
            for (let n = 0; n < memberships; n += 1)
              await paidWithoutRecord(w, n, 'tagged');
            let release = (): void => undefined;
            w.provider.pause = new Promise<void>((resolve) => {
              release = resolve;
            });
            const started = [];
            for (let run = 0; run < runs; run += 1) {
              started.push(w.tick());
              w.time.now += 5 * MINUTE_MS;
            }
            release();
            await Promise.all(started);
            expect(await w.projections()).toEqual(
              expectedProjections(memberships)
            );
            expect([...w.provider.reads].sort()).toEqual(
              subscriptionIdsOf(memberships)
            );
          } finally {
            await w.db.disconnect();
          }
        }
      ),
      { numRuns: 20 }
    );
  });
});

describe('the discovery scan', () => {
  test('an outage of days keeps its place and converges once the provider is back', async () => {
    // regression: billing-discovery-outage-loses-progress
    const w = await openDiscoveryWorld({
      limits: { pageSize: 2, pagesPerRun: 1 },
    });
    try {
      for (let n = 0; n < 5; n += 1) await paidWithoutRecord(w, n, 'linked');
      await w.tick();
      expect((await w.progress())?.cursor).toBe('sub_01');

      w.provider.down = true;
      await w.ticksFor(3 * DAY_MS, 30 * MINUTE_MS);
      const stalled = await w.progress();
      expect(stalled?.cursor).toBe('sub_01');
      expect(Number(stalled?.failures)).toBeGreaterThan(3);
      expect(await w.projections()).toEqual(expectedProjections(2));

      w.provider.down = false;
      await w.ticksFor(2 * 60 * MINUTE_MS);
      expect(await w.projections()).toEqual(expectedProjections(5));
      const recovered = await w.progress();
      expect(recovered?.cursor).toBeNull();
      expect(recovered?.retry_at).toBeNull();
      expect(Number(recovered?.failures)).toBe(0);
    } finally {
      await w.db.disconnect();
    }
  });
});
