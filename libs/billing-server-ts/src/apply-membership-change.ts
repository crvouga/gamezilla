import { scheduleMembershipRecheck } from '@libs/billing-shared-ts/membership-recheck';
import type { MembershipChange } from '@pkgs/billing-root-shared-ts/membership';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';

import { BillingSubscriptionRepository } from './billing-subscription-repository';

export async function projectMembershipChange(args: {
  readonly tx: SqlTx;
  readonly clock: Clock;
  readonly accountId: string;
  readonly change: MembershipChange;
  readonly readAtMs: number;
}): Promise<boolean> {
  const { change } = args;
  const applied = await new BillingSubscriptionRepository(
    args.tx,
    args.clock
  ).upsert({
    provider: change.provider,
    accountId: args.accountId,
    subscriptionId: change.subscriptionId,
    offerPriceKey: change.offerPriceKey,
    status: change.membership.status,
    periodEndMs: change.membership.periodEndMs,
    endsAtPeriodEnd: change.membership.endsAtPeriodEnd,
    creditCents: change.creditCents ?? null,
    readAtMs: args.readAtMs,
  });
  if (applied) {
    await scheduleMembershipRecheck(args.tx, change, args.clock.now());
  }
  return applied;
}

export type Transact = <T>(work: (tx: SqlTx) => Promise<T>) => Promise<T>;

export function transactWith(sql: SqlClient): Transact {
  return (work) => sql.transaction(work);
}

export function transactWithin(tx: SqlTx): Transact {
  return (work) => work(tx);
}

export async function applyMembershipChange(args: {
  readonly sql: SqlClient;
  readonly clock: Clock;
  readonly accountId: string;
  readonly change: MembershipChange;
  readonly readAtMs: number;
}): Promise<boolean> {
  return args.sql.transaction((tx) => projectMembershipChange({ ...args, tx }));
}

function sameReading(a: MembershipChange, b: MembershipChange): boolean {
  return (
    a.subscriptionId === b.subscriptionId &&
    a.offerPriceKey === b.offerPriceKey &&
    a.membership.status === b.membership.status &&
    a.membership.periodEndMs === b.membership.periodEndMs &&
    a.membership.endsAtPeriodEnd === b.membership.endsAtPeriodEnd &&
    (a.creditCents ?? null) === (b.creditCents ?? null)
  );
}

const MAX_PROJECTIONS = 3;

export async function applyCurrentMembership(args: {
  readonly transact: Transact;
  readonly clock: Clock;
  readonly accountId: string;
  readonly change: MembershipChange;
  readonly readAtMs: number;
  readonly read: () => Promise<MembershipChange | null>;
}): Promise<boolean> {
  let change = args.change;
  let readAtMs = args.readAtMs;
  let applied = false;
  for (let attempt = 0; attempt < MAX_PROJECTIONS; attempt++) {
    const written = change;
    const writtenReadAtMs = readAtMs;
    applied =
      (await args.transact((tx) =>
        projectMembershipChange({
          tx,
          clock: args.clock,
          accountId: args.accountId,
          change: written,
          readAtMs: writtenReadAtMs,
        })
      )) || applied;
    readAtMs = args.clock.now();
    const current = await args.read();
    if (
      current === null ||
      current.provider !== written.provider ||
      current.customerId !== written.customerId ||
      sameReading(current, written)
    )
      return applied;
    change = current;
  }
  return applied;
}
