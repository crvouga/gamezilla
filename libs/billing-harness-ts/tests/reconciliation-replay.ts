import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { present } from '@libs/billing-harness-ts/present-value';
import {
  asBoolean,
  asNumber,
  asString,
  field,
  type TlaState,
  type TlaValue,
} from '@libs/billing-harness-ts/tla-trace';
import {
  applyCurrentMembership,
  transactWith,
} from '@libs/billing-server-ts/apply-membership-change';
import { reconcileAccountMembership } from '@libs/billing-server-ts/reconcile-account-membership';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import type {
  MembershipBilling,
  MembershipChange,
} from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { OUTBOX_TABLES } from '@pkgs/outbox-shared-ts/tables';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { clientConfigFixture } from './client-config-fixture';

const ACCOUNT = '11111111-1111-4111-8111-111111111777';
const PROVIDER = 'model';
const CUSTOMER = 'cus_model';
const SUBSCRIPTION = 'sub_model';
const BASE_MS = 1_800_000_000_000;
const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const INSIDE_PERIOD_MS = 60 * 60 * 1000;

export type Content = { readonly st: string; readonly period: number };

export type ModelStep = {
  readonly act: { readonly k: string; readonly r: string; readonly v: number };
  readonly hist: readonly Content[];
  readonly aver: number;
  readonly clock: number;
  readonly up: boolean;
  readonly localVer: number;
  readonly converged: boolean;
};

function content(value: TlaValue): Content {
  return {
    st: asString(field(value, 'st')),
    period: asNumber(field(value, 'period')),
  };
}

function only(value: TlaValue | undefined): TlaValue {
  if (value === undefined) throw new Error('missing TLA variable');
  return field(value, '1');
}

export function modelSteps(states: readonly TlaState[]): readonly ModelStep[] {
  return states.map((state) => {
    const histFn = only(state.get('hist'));
    const aver = asNumber(only(state.get('aver')));
    const local = only(state.get('local'));
    const act = state.get('act');
    const hist: Content[] = [];
    for (let version = 0; version <= aver; version++)
      hist.push(content(field(histFn, String(version))));
    const localVer = asNumber(field(local, 'ver'));
    const authority = present(hist[aver], 'hist[aver]');
    const localContent = content(local);
    return {
      act: {
        k: asString(field(act, 'k')),
        r: asString(field(act, 'r')),
        v: asNumber(field(act, 'v')),
      },
      hist,
      aver,
      clock: asNumber(only(state.get('clock'))),
      up: asBoolean(state.get('up') ?? true),
      localVer,
      converged:
        localVer === aver &&
        localContent.st === authority.st &&
        localContent.period === authority.period,
    };
  });
}

function changeOf(entry: Content): MembershipChange | null {
  if (entry.st === 'none') return null;
  return {
    provider: PROVIDER,
    customerId: CUSTOMER,
    subscriptionId: SUBSCRIPTION,
    offerPriceKey: 'subscription_monthly',
    membership: {
      status: entry.st === 'active' ? 'active' : 'ended',
      periodEndMs: BASE_MS + (entry.period + 1) * PERIOD_MS,
      endsAtPeriodEnd: false,
    },
  };
}

type ProviderWorld = {
  authority: Content;
  up: boolean;
  pending: Content | null;
};

function providerOf(world: ProviderWorld): MembershipBilling {
  const unavailable = () => {
    if (!world.up) throw new Error('provider unavailable');
  };
  return {
    provider: PROVIDER,
    startCheckout: () => Promise.reject(new Error('not modelled')),
    openPortal: () => Promise.reject(new Error('not modelled')),
    cancelMembership: () => Promise.reject(new Error('not modelled')),
    refundPayment: () => Promise.reject(new Error('not modelled')),
    readCallback: async () => ({ kind: 'ignored' }),
    closeCheckouts: async () => null,
    readPayments: async () => [],
    readPaidCheckout: async () => null,
    listMemberships: async () => ({ memberships: [], cursor: null }),
    readLiveMembership: async () => {
      const reading = world.pending;
      if (reading?.st === 'active') world.pending = null;
      if (reading === null) unavailable();
      const live = reading ?? world.authority;
      return live.st === 'active' ? changeOf(live) : null;
    },
    readMembership: async () => {
      const reading = world.pending;
      world.pending = null;
      if (reading === null) unavailable();
      return changeOf(reading ?? world.authority);
    },
  };
}

type Row = Readonly<Record<string, unknown>>;

async function projectionRow(db: SqlClient): Promise<Row | null> {
  const rows = await db.query<Row>(
    sql`SELECT * FROM billing_subscriptions WHERE account_id = ${ACCOUNT}`
  );
  if (rows.length > 1) throw new Error('one modelled subscription, many rows');
  return rows[0] ?? null;
}

function rowContent(row: Row | null): Content {
  if (row === null) return { st: 'none', period: 0 };
  const endMs = Date.parse(String(row['current_period_end']));
  return {
    st: String(row['status']),
    period: Math.round((endMs - BASE_MS) / PERIOD_MS) - 1,
  };
}

function withoutUpdatedAt(row: Row | null): Row | null {
  if (row === null) return null;
  const { updated_at: _updatedAt, ...rest } = row;
  return rest;
}

function sameContent(a: Content, b: Content): boolean {
  return a.st === b.st && a.period === b.period;
}

export type ReplayFinding = { readonly step: number; readonly problem: string };

export type ReplayReport = {
  readonly applies: number;
  readonly staleApplies: number;
  readonly unavailable: number;
  readonly findings: readonly ReplayFinding[];
  readonly endedConverged: boolean;
};

async function openWorld(world: ProviderWorld, time: { now: number }) {
  const db: SqlClient = SqlClientImplBunSqlite.open(':memory:');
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
  await db.run(
    sql`INSERT INTO auth_external_accounts (id, user_id, provider, external_id) VALUES (${`billing:${PROVIDER}:${CUSTOMER}`}, ${ACCOUNT}, ${`billing:${PROVIDER}`}, ${CUSTOMER})`
  );
  const clock = { now: () => time.now };
  const membership = providerOf(world);
  const billing = createMembershipProviders({
    all: [membership],
    checkout: PROVIDER,
  });
  return {
    db,
    clock,
    membership,
    deps: {
      getSqlClient: () => db,
      billing,
      requireAuth: () => Promise.reject(new Error('not modelled')),
      createId: () => 'unused',
      clock,
      log: createNoopLogger(),
      notifyUser: async () => {},
    },
  };
}

type World = Awaited<ReturnType<typeof openWorld>>;

type Reading = { readonly content: Content; readonly readAtMs: number };

async function applyReading(
  world: World,
  provider: ProviderWorld,
  taken: Reading
): Promise<boolean> {
  const reading = taken.content;
  const change = changeOf(reading);
  if (change === null) return true;
  try {
    provider.pending = reading;
    const outcome = await reconcileAccountMembership({
      deps: world.deps,
      accountId: ACCOUNT,
    });
    if (provider.pending === null) return outcome.kind !== 'unavailable';
    provider.pending = null;
    await applyCurrentMembership({
      transact: transactWith(world.db),
      clock: world.clock,
      accountId: ACCOUNT,
      change,
      readAtMs: taken.readAtMs,
      read: () => world.membership.readMembership(SUBSCRIPTION),
    });
    return true;
  } catch {
    provider.pending = null;
    return false;
  }
}

function relationProblem(step: ModelStep, real: Content): string | null {
  for (let version = step.localVer; version <= step.aver; version++) {
    if (sameContent(present(step.hist[version], 'step.hist[version]'), real))
      return null;
  }
  return `projection ${JSON.stringify(real)} is no authoritative state between the model's installed read v${String(step.localVer)} and the provider's v${String(step.aver)}`;
}

type Tally = {
  applies: number;
  staleApplies: number;
  unavailable: number;
  readonly findings: ReplayFinding[];
};

type Session = {
  readonly world: World;
  readonly provider: ProviderWorld;
  readonly readings: Map<string, Reading>;
  readonly time: { now: number };
  readonly tally: Tally;
};

async function atReadTime<T>(
  session: Session,
  reading: Reading,
  run: () => Promise<T>
): Promise<T> {
  const stepTime = session.time.now;
  session.time.now = reading.readAtMs;
  try {
    return await run();
  } finally {
    session.time.now = stepTime;
  }
}

async function checkIdempotent(
  session: Session,
  reading: Reading
): Promise<string | null> {
  const { world, provider } = session;
  const once = withoutUpdatedAt(await projectionRow(world.db));
  if (
    !(await atReadTime(session, reading, () =>
      applyReading(world, provider, reading)
    ))
  )
    return null;
  const twice = withoutUpdatedAt(await projectionRow(world.db));
  return JSON.stringify(once) === JSON.stringify(twice)
    ? null
    : `applying the same reading twice changed the projection: ${JSON.stringify(once)} then ${JSON.stringify(twice)}`;
}

async function replayApply(
  session: Session,
  reading: Reading | undefined
): Promise<string | null> {
  if (reading === undefined) return 'apply without a read';
  session.tally.applies += 1;
  if (
    !(await atReadTime(session, reading, () =>
      applyReading(session.world, session.provider, reading)
    ))
  )
    session.tally.unavailable += 1;
  return checkIdempotent(session, reading);
}

async function replayStep(
  session: Session,
  step: ModelStep
): Promise<readonly string[]> {
  const problems: string[] = [];
  const { readings } = session;
  if (step.act.k === 'read')
    readings.set(step.act.r, {
      content: present(step.hist[step.act.v], 'step.hist[step.act.v]'),
      readAtMs: session.time.now,
    });
  if (step.act.k === 'apply' || step.act.k === 'fenced') {
    if (step.act.k === 'fenced') session.tally.staleApplies += 1;
    const reading = readings.get(step.act.r);
    readings.delete(step.act.r);
    const problem = await replayApply(session, reading);
    if (problem !== null) problems.push(problem);
  }
  const relation = relationProblem(
    step,
    rowContent(await projectionRow(session.world.db))
  );
  if (relation !== null) problems.push(relation);
  return problems;
}

export async function replay(
  steps: readonly ModelStep[]
): Promise<ReplayReport> {
  const first = present(steps[0], 'steps[0]');
  const provider: ProviderWorld = {
    authority: present(first.hist[first.aver], 'first.hist[first.aver]'),
    up: first.up,
    pending: null,
  };
  const time = { now: BASE_MS };
  const session: Session = {
    world: await openWorld(provider, time),
    provider,
    readings: new Map(),
    time,
    tally: { applies: 0, staleApplies: 0, unavailable: 0, findings: [] },
  };
  const { tally } = session;
  try {
    for (const [index, step] of steps.entries()) {
      provider.authority = present(
        step.hist[step.aver],
        'step.hist[step.aver]'
      );
      provider.up = step.up;
      time.now = BASE_MS + step.clock * PERIOD_MS + INSIDE_PERIOD_MS + index;
      for (const problem of await replayStep(session, step))
        tally.findings.push({ step: index, problem });
    }
    const last = present(steps.at(-1), 'steps.at(-1)');
    const real = rowContent(await projectionRow(session.world.db));
    if (
      last.converged &&
      !sameContent(real, present(last.hist[last.aver], 'last.hist[last.aver]'))
    )
      tally.findings.push({
        step: steps.length - 1,
        problem: `model converged but the projection is ${JSON.stringify(real)}`,
      });
    return { ...tally, endedConverged: last.converged };
  } finally {
    await session.world.db.disconnect();
  }
}
