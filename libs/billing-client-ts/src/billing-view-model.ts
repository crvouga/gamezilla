import {
  rowConfirmationChangesAtMs,
  rowGrantsMembership,
  rowMembershipConfirmation,
  rowMembershipLapsesAtMs,
} from '@libs/billing-shared-ts/governing-row';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import type {
  OfferPriceSpec,
  PlusMembershipOffer,
} from '@pkgs/billing-root-shared-ts/offer';
import { paidAccessEndsAtMs } from '@pkgs/billing-root-shared-ts/precedence';
import { numberFormat } from '@pkgs/intl-format-client-ts/intl-format';

export type BillingTier = 'free' | 'paid';

export type MembershipState =
  | 'loading'
  | 'none'
  | 'incomplete'
  | 'trialing'
  | 'active'
  | 'canceling'
  | 'delinquent'
  | 'ended';

export type BillingPrimaryAction = 'subscribe' | 'unlock' | 'none';

export type BillingNotice =
  | 'unavailable'
  | 'delinquent'
  | 'incomplete'
  | 'offline'
  | 'confirming'
  | 'unconfirmed'
  | 'unverified';

export type BillingViewInput = {
  readonly canView: boolean;
  readonly canSubscribe: boolean;
  readonly canManage: boolean;
  readonly subscribeUnlockLabel: string | null;
  readonly hasCustomer: boolean;
  readonly row: MembershipRow | null;
  readonly nowMs: number;
  readonly graceMs: number;
  readonly confirmedAtMs: number | null;
  readonly online: boolean;
  readonly loading: boolean;
  readonly checkoutReturnedAtMs: number | null;
};

export type BillingView = {
  readonly tier: BillingTier;
  readonly state: MembershipState;
  readonly periodEndMs: number | null;
  readonly accessEndsMs: number | null;
  readonly daysLeft: number | null;
  readonly priceKey: string | null;
  readonly primary: BillingPrimaryAction;
  readonly unlockLabel: string | null;
  readonly manage: boolean;
  readonly checkAgain: boolean;
  readonly askProvider: boolean;
  readonly notice: BillingNotice | null;
  readonly showPricing: boolean;
  readonly creditCents: number;
};

const DAY_MS = 86_400_000;

export const CHECKOUT_CONFIRMING_MS = 2 * 60_000;

const NOT_RENEWING: ReadonlySet<MembershipState> = new Set<MembershipState>([
  'canceling',
  'delinquent',
  'ended',
]);

const NO_DATE: ReadonlySet<MembershipState> = new Set<MembershipState>([
  'loading',
  'none',
  'incomplete',
]);
const NO_PLAN: ReadonlySet<MembershipState> = new Set<MembershipState>([
  'loading',
  'none',
]);

export function membershipStateOf(row: MembershipRow | null): MembershipState {
  const canceling =
    row?.cancel_at_period_end === true || row?.cancel_at_period_end === 1;
  switch (row?.status) {
    case 'incomplete':
      return 'incomplete';
    case 'trialing':
      return canceling ? 'canceling' : 'trialing';
    case 'active':
      return canceling ? 'canceling' : 'active';
    case 'delinquent':
      return 'delinquent';
    case 'ended':
      return 'ended';
    default:
      return 'none';
  }
}

function periodEndOf(row: MembershipRow | null): number | null {
  if (row === null || row.current_period_end === null) return null;
  const parsed = Date.parse(row.current_period_end);
  return Number.isFinite(parsed) ? parsed : null;
}

function creditCentsOf(row: MembershipRow | null): number {
  const raw = row?.credit_cents;
  if (raw === null || raw === undefined || raw === '') return 0;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.trunc(parsed));
}

type CheckoutReturn = 'confirming' | 'unconfirmed' | null;

function checkoutReturnOf(
  input: BillingViewInput,
  state: MembershipState
): CheckoutReturn {
  const returnedAt = input.checkoutReturnedAtMs;
  if (returnedAt === null || !input.canView || !input.canManage) return null;
  if (state !== 'none' && state !== 'ended') return null;
  return input.nowMs < returnedAt + CHECKOUT_CONFIRMING_MS
    ? 'confirming'
    : 'unconfirmed';
}

const UNCONFIRMED_STATES: ReadonlySet<MembershipState> =
  new Set<MembershipState>(['none', 'incomplete', 'ended']);

function asksProvider(
  input: BillingViewInput,
  state: MembershipState,
  unverified: boolean
): boolean {
  return (
    input.canView &&
    input.canManage &&
    input.online &&
    (UNCONFIRMED_STATES.has(state) || unverified)
  );
}

function providerUnverified(
  input: BillingViewInput,
  row: MembershipRow | null
): boolean {
  const confirmation = rowMembershipConfirmation(row, input);
  return confirmation === 'stale' || confirmation === 'unverified';
}

function primaryOf(
  input: BillingViewInput,
  state: MembershipState,
  tier: BillingTier,
  checkout: CheckoutReturn
): BillingPrimaryAction {
  if (!input.canView || state === 'loading') return 'none';
  if (checkout === 'confirming') return 'none';
  const open =
    state === 'ended' ||
    (tier === 'free' && (state === 'none' || state === 'incomplete'));
  if (!open) return 'none';
  if (input.canSubscribe) return 'subscribe';
  return input.subscribeUnlockLabel === null ? 'none' : 'unlock';
}

type NoticeFacts = {
  readonly state: MembershipState;
  readonly primary: BillingPrimaryAction;
  readonly checkout: CheckoutReturn;
  readonly unverified: boolean;
};

function noticeOf(
  input: BillingViewInput,
  facts: NoticeFacts
): BillingNotice | null {
  const { state, primary, checkout } = facts;
  if (!input.canView) return 'unavailable';
  if (checkout === 'confirming') return 'confirming';
  if (primary === 'subscribe' && !input.online) return 'offline';
  if (checkout === 'unconfirmed') return 'unconfirmed';
  if (facts.unverified) return 'unverified';
  if (state === 'delinquent') return 'delinquent';
  if (state === 'incomplete') return 'incomplete';
  return null;
}

function accessEndsOf(
  input: BillingViewInput,
  state: MembershipState,
  periodEndMs: number | null
): number | null {
  if (periodEndMs === null || !NOT_RENEWING.has(state)) return null;
  const endsMs = paidAccessEndsAtMs(periodEndMs, input.graceMs);
  return endsMs < input.nowMs ? null : endsMs;
}

function confirmingEndsAtMs(input: BillingViewInput): number | null {
  if (input.checkoutReturnedAtMs === null) return null;
  const endsAt = input.checkoutReturnedAtMs + CHECKOUT_CONFIRMING_MS;
  return endsAt > input.nowMs ? endsAt : null;
}

export function billingViewChangesAtMs(input: BillingViewInput): number | null {
  const row = input.canManage ? input.row : null;
  const changes = [
    rowMembershipLapsesAtMs(row, input),
    rowConfirmationChangesAtMs(row, input),
    confirmingEndsAtMs(input),
  ].filter((changeMs): changeMs is number => changeMs !== null);
  return changes.length === 0 ? null : Math.min(...changes);
}

function loadingOf(
  input: BillingViewInput,
  row: MembershipRow | null
): boolean {
  return input.canManage && input.loading && row === null;
}

function daysLeftOf(periodEndMs: number | null, nowMs: number): number | null {
  if (periodEndMs === null || periodEndMs < nowMs) return null;
  return Math.ceil((periodEndMs - nowMs) / DAY_MS);
}

function priceKeyOf(
  state: MembershipState,
  row: MembershipRow | null
): string | null {
  return NO_PLAN.has(state) ? null : (row?.price_key ?? null);
}

function manageOf(input: BillingViewInput, loading: boolean): boolean {
  return !loading && input.canView && input.canManage && input.hasCustomer;
}

export function buildBillingView(input: BillingViewInput): BillingView {
  const row = input.canManage ? input.row : null;
  const loading = loadingOf(input, row);
  const state: MembershipState = loading ? 'loading' : membershipStateOf(row);
  const tier: BillingTier = rowGrantsMembership(row, input) ? 'paid' : 'free';
  const periodEndMs = NO_DATE.has(state) ? null : periodEndOf(row);
  const checkout = checkoutReturnOf(input, state);
  const primary = primaryOf(input, state, tier, checkout);
  const unverified = !loading && providerUnverified(input, row);
  return {
    tier,
    state,
    periodEndMs,
    accessEndsMs: accessEndsOf(input, state, periodEndMs),
    daysLeft: daysLeftOf(periodEndMs, input.nowMs),
    priceKey: priceKeyOf(state, row),
    primary,
    unlockLabel: primary === 'unlock' ? input.subscribeUnlockLabel : null,
    manage: manageOf(input, loading),
    checkAgain: checkout === 'unconfirmed' || unverified,
    askProvider: asksProvider(input, state, unverified),
    notice: noticeOf(input, { state, primary, checkout, unverified }),
    showPricing: input.canView,
    creditCents: creditCentsOf(row),
  };
}

export type PriceSummary = {
  readonly key: string;
  readonly interval: OfferPriceSpec['interval'];
  readonly unitAmount: number;
  readonly currency: string;
  readonly perMonthAmount: number;
  readonly savingsPercent: number | null;
  readonly trialDays: number;
};

export function summarizeOffer(
  offer: PlusMembershipOffer
): readonly PriceSummary[] {
  const specs = offer.switchablePriceKeys.flatMap((key) => {
    const spec = offer.prices[key];
    return spec === undefined ? [] : [spec];
  });
  const monthly = specs.find((spec) => spec.interval === 'month');
  return specs.map((spec) => {
    const months = spec.interval === 'year' ? 12 : 1;
    const fullPrice =
      monthly !== undefined && monthly.currency === spec.currency
        ? monthly.unitAmount * months
        : null;
    const savings =
      fullPrice === null || fullPrice <= 0 || spec.interval === 'month'
        ? null
        : Math.round((1 - spec.unitAmount / fullPrice) * 100);
    return {
      key: spec.key,
      interval: spec.interval,
      unitAmount: spec.unitAmount,
      currency: spec.currency,
      perMonthAmount: Math.floor(spec.unitAmount / months),
      savingsPercent: savings !== null && savings > 0 ? savings : null,
      trialDays: spec.trialPeriodDays ?? 0,
    };
  });
}

export function formatMinorUnits(
  amount: number,
  currency: string,
  locale: string
): string {
  const format = numberFormat(locale, {
    style: 'currency',
    currency: currency.toUpperCase(),
  });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(amount / 10 ** digits);
}
