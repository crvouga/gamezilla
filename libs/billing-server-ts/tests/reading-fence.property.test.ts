import { describe, expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import {
  applyCurrentMembership,
  projectMembershipChange,
  transactWith,
} from '@libs/billing-server-ts/apply-membership-change';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type {
  MembershipChange,
  MembershipStatus,
} from '@pkgs/billing-root-shared-ts/membership';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import fc from 'fast-check';

const ACCOUNT = '11111111-1111-4111-8111-111111111414';
const NOW = 1_800_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Reading = {
  readonly status: MembershipStatus;
  readonly periodEndMs: number;
  readonly readAtMs: number;
};

function changeOf(reading: Pick<Reading, 'status' | 'periodEndMs'>) {
  const change: MembershipChange = {
    provider: 'stub',
    customerId: 'cus_fence',
    subscriptionId: 'sub_fence',
    offerPriceKey: 'subscription_monthly',
    membership: {
      status: reading.status,
      periodEndMs: reading.periodEndMs,
      endsAtPeriodEnd: false,
    },
  };
  return change;
}

async function openStore() {
  const db: SqlClient = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([...AUTH_TABLES, ...BILLING_TABLES, ...OUTBOX_TABLES])
  );
  const time = { now: NOW };
  return { db, time, clock: { now: () => time.now } };
}

type Store = Awaited<ReturnType<typeof openStore>>;

async function stored(store: Store) {
  const rows = await store.db.query(
    sql<{
      status: string;
      current_period_end: string;
      read_at: string;
    }>`SELECT status, current_period_end, read_at FROM billing_subscriptions`
  );
  const row = rows[0];
  return row === undefined
    ? null
    : {
        status: row.status,
        periodEndMs: Date.parse(row.current_period_end),
        readAtMs: Date.parse(row.read_at),
      };
}

function project(store: Store, reading: Reading): Promise<boolean> {
  return store.db.transaction((tx) =>
    projectMembershipChange({
      tx,
      clock: store.clock,
      accountId: ACCOUNT,
      change: changeOf(reading),
      readAtMs: reading.readAtMs,
    })
  );
}

const providerHistory = fc
  .array(
    fc.record({
      status: fc.constantFrom<MembershipStatus>('active', 'trialing', 'ended'),
      periodEndMs: fc
        .integer({ min: 1, max: 400 })
        .map((d) => NOW + d * DAY_MS),
      readGapMs: fc.integer({ min: 0, max: 3 }),
    }),
    { minLength: 1, maxLength: 7 }
  )
  .map((entries) => {
    let readAtMs = NOW;
    return entries.map((entry) => {
      readAtMs += entry.readGapMs;
      return {
        status: entry.status,
        periodEndMs: entry.periodEndMs,
        readAtMs,
      };
    });
  });

describe('a membership reading', () => {
  test('taken before a newer one never overwrites it, whatever order the writes commit in', async () => {
    await assertProperty(
      'projection keeps the newest reading',
      fc.asyncProperty(
        providerHistory.chain((readings) =>
          fc.tuple(
            fc.constant(readings),
            fc.shuffledSubarray(readings, {
              minLength: readings.length,
              maxLength: readings.length,
            })
          )
        ),
        async ([readings, commitOrder]) => {
          const store = await openStore();
          try {
            let newestMs = Number.NEGATIVE_INFINITY;
            for (const reading of commitOrder) {
              store.time.now += 1;
              const applied = await project(store, reading);
              expect(applied).toBe(reading.readAtMs >= newestMs);
              newestMs = Math.max(newestMs, reading.readAtMs);
              expect((await stored(store))?.readAtMs).toBe(newestMs);
            }
            const lastRead = Math.max(...readings.map((r) => r.readAtMs));
            const finals = commitOrder.filter((r) => r.readAtMs === lastRead);
            const lastCommitted = finals.at(-1);
            expect(await stored(store)).toEqual(
              lastCommitted === undefined
                ? null
                : {
                    status: lastCommitted.status,
                    periodEndMs: lastCommitted.periodEndMs,
                    readAtMs: lastCommitted.readAtMs,
                  }
            );
          } finally {
            await store.db.disconnect();
          }
        }
      )
    );
  });

  test('from a slow reconciler never shows after the cancellation it missed was installed', async () => {
    // regression: billing-older-reading-overwrites-newer
    const store = await openStore();
    try {
      const periodEndMs = NOW + 30 * DAY_MS;
      const ended = changeOf({ status: 'ended', periodEndMs });
      const stillActive = changeOf({ status: 'active', periodEndMs });
      store.time.now = NOW + 1_000;
      await applyCurrentMembership({
        transact: transactWith(store.db),
        clock: store.clock,
        accountId: ACCOUNT,
        change: ended,
        readAtMs: NOW + 500,
        read: () => Promise.resolve(ended),
      });

      store.time.now = NOW + 2_000;
      const seenAfterEachWrite: (string | undefined)[] = [];
      await applyCurrentMembership({
        transact: async (work) => {
          const result = await store.db.transaction(work);
          seenAfterEachWrite.push((await stored(store))?.status);
          return result;
        },
        clock: store.clock,
        accountId: ACCOUNT,
        change: stillActive,
        readAtMs: NOW,
        read: () => Promise.resolve(ended),
      });

      expect(seenAfterEachWrite).toEqual(['ended', 'ended']);
    } finally {
      await store.db.disconnect();
    }
  });
});
