import { afterEach, describe, expect, test } from 'bun:test';
import { billingSummary } from '@libs/billing-shared-ts/billing-summary-query';
import type { MembershipChange } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { createExternalReads } from '@pkgs/sync-engine-server-ts/external-reads';
import { runQuery } from '@pkgs/sync-engine-server-ts/run-query';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import { billingSummaryRunner } from '../src/billing-summary-runner';
import { dbScope, offerBilling } from './billing-db';
import { linkCustomer, stubProvider } from './stub-provider';

const NOW = 1_800_000_000_000;

const LIVE: MembershipChange = {
  provider: 'stub',
  customerId: 'cus_paid',
  subscriptionId: 'sub_paid',
  offerPriceKey: 'subscription_monthly',
  membership: {
    status: 'trialing',
    periodEndMs: NOW + 86_400_000,
    endsAtPeriodEnd: false,
  },
};

const dbs = dbScope();

afterEach(dbs.closeAll);

const ACCOUNT = { actorId: 'acc_1', accountId: 'acc_1', isAnon: false };
const GUEST = { actorId: 'acc_1', accountId: null, isAnon: true };

type SummaryArgs = {
  readonly reading: MembershipChange | null | 'down';
  readonly linked: boolean;
  readonly stored?: string;
  readonly db?: SqlClient;
  readonly time?: ReturnType<typeof createHarnessClock>;
  readonly external?: ReturnType<typeof createExternalReads>;
  readonly asked?: string[];
};

async function seeded(args: SummaryArgs) {
  const db = args.db ?? (await dbs.open());
  await offerBilling(db, true);
  const time = args.time ?? createHarnessClock({ startMs: NOW });
  const asked = args.asked ?? [];
  const provider = stubProvider({
    readLiveMembership: async (customerId) => {
      asked.push(customerId);
      if (args.reading === 'down') throw new Error('provider down');
      return args.reading;
    },
  });
  const providers = createMembershipProviders({
    all: [provider],
    checkout: 'stub',
  });
  if (args.linked) await linkCustomer(db, 'stub', 'cus_paid');
  if (args.stored !== undefined)
    await db.run(
      sql`INSERT INTO billing_subscriptions (id, account_id, provider, provider_subscription_id, status, current_period_end) VALUES (${'stub:sub_1'}, ${'acc_1'}, ${'stub'}, ${'sub_1'}, ${args.stored}, ${'2999-01-01T00:00:00.000Z'})`
    );
  const external =
    args.external ??
    createExternalReads({ now: time.clock.now, timers: time.timers });
  return { db, time, asked, providers, external };
}

async function answer(args: SummaryArgs, auth: typeof ACCOUNT | typeof GUEST) {
  const { db, time, asked, providers, external } = await seeded(args);
  const response = await runQuery(
    {
      db,
      registry: queryRegistry([billingSummary]),
      runners: resultRunnerRegistry([billingSummaryRunner(() => providers)]),
      composed: { external, timers: time.timers },
      auth: {
        ...auth,
        deviceId: 'device-1',
        now: () => new Date(time.clock.now()),
      },
      nextCheckpoint: () => '1',
    },
    { name: 'billingSummary', params: {} }
  );
  return { response, asked, db };
}

async function summarize(args: SummaryArgs) {
  const { response, asked, db } = await answer(args, ACCOUNT);
  if (response.status !== 'ok' || !('result' in response))
    throw new Error(`unexpected ${response.status}`);
  return {
    value: response.result.value,
    asOf: response.result.sourceAsOf,
    asked,
    db,
  };
}

describe('billingSummary', () => {
  test('a caller without an account is denied before any provider is asked', async () => {
    // regression: billing-summary-unauthorized
    const { response, asked } = await answer(
      { reading: LIVE, linked: true },
      GUEST
    );
    expect([response.status, asked]).toEqual(['denied', []]);
  });

  test('a confirmed membership is answered from the materialized row without a provider read', async () => {
    const { value, asOf, asked } = await summarize({
      reading: null,
      linked: true,
      stored: 'active',
    });
    expect(value).toMatchObject({
      confirmedBy: 'materialized',
      membership: { status: 'active' },
    });
    expect(asOf).toBeNull();
    expect(asked).toEqual([]);
  });

  test('an unconfirmed account is answered from the provider with its read time as the source currency', async () => {
    const { value, asOf, asked } = await summarize({
      reading: LIVE,
      linked: true,
    });
    expect(value).toMatchObject({
      confirmedBy: 'provider',
      membership: { status: 'trialing', price_key: 'subscription_monthly' },
    });
    expect(asOf).toBe(new Date(NOW).toISOString());
    expect(asked).toEqual(['cus_paid']);
  });

  test('reading never writes the materialized state', async () => {
    const { db } = await summarize({ reading: LIVE, linked: true });
    expect(
      await db.query(sql<{ id: string }>`SELECT id FROM billing_subscriptions`)
    ).toEqual([]);
  });

  test('an account that never reached checkout costs the provider nothing', async () => {
    const { value, asked } = await summarize({ reading: LIVE, linked: false });
    expect(value).toEqual({ membership: null, confirmedBy: 'materialized' });
    expect(asked).toEqual([]);
  });
});

describe('billingSummary, reading the provider repeatedly or not at all', () => {
  test('devices share one provider read inside its freshness window', async () => {
    const time = createHarnessClock({ startMs: NOW });
    const external = createExternalReads({
      now: time.clock.now,
      timers: time.timers,
    });
    const asked: string[] = [];
    const { db } = await summarize({
      reading: LIVE,
      linked: true,
      time,
      external,
      asked,
    });
    await summarize({
      reading: LIVE,
      linked: false,
      time,
      external,
      asked,
      db,
    });
    expect(asked).toEqual(['cus_paid']);
  });

  test('a provider outage falls back to the materialized state instead of failing', async () => {
    const { value, asOf } = await summarize({ reading: 'down', linked: true });
    expect(value).toEqual({ membership: null, confirmedBy: 'materialized' });
    expect(asOf).toBeNull();
  });
});
