import type { BillingViewInput } from '@libs/billing-client-ts/billing-view-model';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';

export const NOW = Date.parse('2026-09-21T12:00:00.000Z');
export const DAY = 86_400_000;
export const PERIOD_END = new Date(NOW + 10 * DAY).toISOString();
export const PAST_END = new Date(NOW - 3 * DAY).toISOString();

export type Caller = 'guest' | 'account';
export const CALLERS: readonly Caller[] = ['guest', 'account'];

export const UNLOCK_LABEL = 'Sign in';

export const ROW_KIND_LIST = [
  'none',
  'incomplete',
  'trialing',
  'active',
  'canceling',
  'delinquent',
  'ended',
] as const;

export type RowKind = (typeof ROW_KIND_LIST)[number];

export const ROW_KINDS: Record<RowKind, MembershipRow | null> = {
  none: null,
  incomplete: row('incomplete'),
  trialing: row('trialing'),
  active: row('active'),
  canceling: row('active', true),
  delinquent: row('delinquent'),
  ended: row('ended', false, PAST_END),
};

export const MEMBER_KINDS: ReadonlySet<RowKind> = new Set<RowKind>([
  'trialing',
  'active',
  'canceling',
  'delinquent',
]);

const SWITCHES: readonly boolean[] = [true, false];

export type MatrixCase = {
  readonly caller: Caller;
  readonly kind: RowKind;
  readonly enabled: boolean;
  readonly hasCustomer: boolean;
};

function matrixCasesFor(caller: Caller): MatrixCase[] {
  return ROW_KIND_LIST.flatMap((kind) =>
    SWITCHES.flatMap((enabled) =>
      SWITCHES.map((hasCustomer) => ({ caller, kind, enabled, hasCustomer }))
    )
  );
}

export const MATRIX_CASES: readonly MatrixCase[] = CALLERS.flatMap((caller) =>
  matrixCasesFor(caller)
);

export function matrixCaseName({
  caller,
  kind,
  enabled,
  hasCustomer,
}: MatrixCase): string {
  return `${caller} · ${kind} · billing ${enabled ? 'on' : 'off'} · ${hasCustomer ? 'customer' : 'no customer'}`;
}

export function row(
  status: string,
  cancel = false,
  end: string = PERIOD_END
): MembershipRow {
  return {
    status,
    price_key: 'subscription_monthly',
    current_period_end: end,
    cancel_at_period_end: cancel ? 1 : 0,
    confirmed_at: null,
  };
}

export function inputFor(
  caller: Caller,
  kind: RowKind,
  billingEnabled: boolean,
  hasCustomer: boolean
): BillingViewInput {
  const account = caller === 'account';
  return {
    canView: billingEnabled,
    canSubscribe: billingEnabled && account,
    canManage: account,
    subscribeUnlockLabel: account ? null : UNLOCK_LABEL,
    hasCustomer,
    row: ROW_KINDS[kind],
    nowMs: NOW,
    graceMs: 0,
    confirmedAtMs: null,
    online: true,
    loading: false,
    checkoutReturnedAtMs: null,
  };
}
