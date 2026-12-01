import { describe, expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import {
  applyCurrentMembership,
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
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';

const ACCOUNT = '11111111-1111-4111-8111-111111111414';
const NOW = 1_800_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

function changeOf(reading: {
  readonly status: MembershipStatus;
  readonly periodEndMs: number;
}) {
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

describe('a membership reading', () => {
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
