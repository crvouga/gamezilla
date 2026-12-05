import type { ContractSituation } from '@pkgs/billing-root-shared-ts/contract-fixtures';
import {
  CONTRACT_ENDED_AT_MS,
  CONTRACT_NOW_MS,
  CONTRACT_OFFER,
  CONTRACT_PERIOD_END_MS,
} from '@pkgs/billing-root-shared-ts/contract-fixtures';
import type {
  CallbackResult,
  MembershipBilling,
  MembershipChange,
  MembershipListPage,
  MembershipListRequest,
  MembershipStatus,
  OpenPortalInput,
  ReadCallbackInput,
  StartCheckoutInput,
  StartCheckoutResult,
} from '@pkgs/billing-root-shared-ts/membership';
import { describeMembershipBillingContract } from '@pkgs/billing-root-shared-ts/membership-billing-contract';
import type {
  ContractSignature,
  ContractSubscription,
  MembershipBillingContractHarness,
} from '@pkgs/billing-root-shared-ts/membership-contract-harness';
import { isMembershipListed } from '@pkgs/billing-root-shared-ts/precedence';

type Phase =
  | 'trial'
  | 'paid'
  | 'stopping'
  | 'dunning'
  | 'lapsed'
  | 'over'
  | 'cut_short'
  | 'pending'
  | 'abandoned'
  | 'frozen';

const PHASE_OF: Readonly<Record<ContractSituation, Phase>> = {
  trialing: 'trial',
  active: 'paid',
  canceling: 'stopping',
  renewal_failed: 'dunning',
  retries_exhausted: 'lapsed',
  ended_at_period_end: 'over',
  canceled_immediately: 'cut_short',
  first_payment_incomplete: 'pending',
  first_payment_expired: 'abandoned',
  paused: 'frozen',
};

const STATUS_OF: Readonly<Record<Phase, MembershipStatus>> = {
  trial: 'trialing',
  paid: 'active',
  stopping: 'active',
  dunning: 'delinquent',
  lapsed: 'ended',
  over: 'ended',
  cut_short: 'ended',
  pending: 'incomplete',
  abandoned: 'ended',
  frozen: 'ended',
};

type Plan = {
  readonly ref: string;
  readonly holder: string;
  readonly phase: Phase;
  readonly sku: string;
  readonly paidThrough: number;
  readonly stoppedAt: number | null;
  readonly buyer: string | null;
};

const SECRET = 'other-secret';

function sign(secret: string, t: number, body: string): string {
  const hasher = new Bun.CryptoHasher('sha256', secret);
  hasher.update(`${String(t)}:${body}`);
  return hasher.digest('hex');
}

type OtherProvider = {
  readonly plans: Map<string, Plan>;
  readonly closed: Map<string, number>;
  down: boolean;
  newHolder(): string;
};

function openOtherProvider(): OtherProvider {
  let holders = 0;
  return {
    plans: new Map(),
    closed: new Map(),
    down: false,
    newHolder: () => {
      holders += 1;
      return `holder-${String(holders)}`;
    },
  };
}

class OtherProviderBilling implements MembershipBilling {
  readonly provider = 'other';
  async cancelMembership(id: string): Promise<void> {
    const plan = this.world.plans.get(id);
    if (plan !== undefined)
      this.world.plans.set(id, { ...plan, phase: 'over' });
  }
  async closeCheckouts(holder: string): Promise<MembershipChange | null> {
    if (this.world.down) throw new Error('other provider: 503');
    this.world.closed.set(holder, (this.world.closed.get(holder) ?? 0) + 1);
    const live = this.livePlan(holder);
    return live === undefined ? null : this.changeOf(live, false);
  }

  async readLiveMembership(holder: string): Promise<MembershipChange | null> {
    if (this.world.down) throw new Error('other provider: 503');
    const live = this.livePlan(holder);
    return live === undefined ? null : this.changeOf(live, false);
  }

  private livePlan(holder: string): Plan | undefined {
    return [...this.world.plans.values()].find(
      (plan) =>
        plan.holder === holder &&
        ['trialing', 'active', 'delinquent'].includes(STATUS_OF[plan.phase])
    );
  }

  async readPayments() {
    return [];
  }
  async refundPayment(): Promise<void> {
    throw new Error('This contract fixture has no payments');
  }

  constructor(private readonly world: OtherProvider) {}

  startCheckout(input: StartCheckoutInput): Promise<StartCheckoutResult> {
    const customerId = input.customerId ?? this.world.newHolder();
    const live = this.livePlan(customerId);
    if (live !== undefined) {
      return Promise.resolve({
        kind: 'live_membership',
        customerId,
        change: this.changeOf(live, false),
      });
    }
    const page = this.world.closed.get(customerId) ?? 0;
    return Promise.resolve({
      kind: 'checkout',
      customerId,
      url: `https://other.test/pay?holder=${customerId}&page=${String(page)}`,
    });
  }

  openPortal(input: OpenPortalInput): Promise<{ readonly url: string }> {
    return Promise.resolve({
      url: `https://other.test/manage?holder=${input.customerId}`,
    });
  }

  readCallback(input: ReadCallbackInput): Promise<CallbackResult> {
    const header = input.headers.get('x-other-signature');
    const [t, digest] = header?.split('.') ?? [];
    const sentAt = Number(t);
    if (
      digest === undefined ||
      !Number.isFinite(sentAt) ||
      Math.abs(CONTRACT_NOW_MS - sentAt) > 300_000 ||
      digest !== sign(SECRET, sentAt, input.rawBody)
    ) {
      return Promise.resolve({ kind: 'unverified' });
    }
    const event = parseOtherEvent(input.rawBody);
    if (!event.topic.startsWith('plan.')) {
      return Promise.resolve({ kind: 'ignored' });
    }
    if (this.world.down) {
      return Promise.reject(new Error('other provider: 503'));
    }
    const plan = this.world.plans.get(event.ref);
    if (plan === undefined) return Promise.resolve({ kind: 'ignored' });
    return Promise.resolve({
      kind: 'membership',
      ...this.changeOf(plan, event.topic === 'plan.subscription_ended'),
    });
  }

  readPaidCheckout(_sessionId: string): Promise<null> {
    return Promise.resolve(null);
  }

  readMembership(ref: string): Promise<MembershipChange | null> {
    if (this.world.down) {
      return Promise.reject(new Error('other provider: 503'));
    }
    const plan = this.world.plans.get(ref);
    return Promise.resolve(
      plan === undefined ? null : this.changeOf(plan, false)
    );
  }

  listMemberships(request: MembershipListRequest): Promise<MembershipListPage> {
    if (this.world.down) {
      return Promise.reject(new Error('other provider: 503'));
    }
    const live = [...this.world.plans.values()]
      .filter((plan) => plan.ref > (request.cursor ?? ''))
      .filter(
        (plan) =>
          request.customerId === null || plan.holder === request.customerId
      )
      .filter((plan) =>
        isMembershipListed(
          this.changeOf(plan, false).membership,
          request.endedSinceMs
        )
      )
      .sort((a, b) => (a.ref < b.ref ? -1 : 1));
    const page = live.slice(0, request.limit);
    return Promise.resolve({
      memberships: page.map((plan) => ({
        subscriptionId: plan.ref,
        customerId: plan.holder,
        accountId: plan.buyer,
        membership: this.changeOf(plan, false).membership,
      })),
      cursor: live.length > page.length ? (page.at(-1)?.ref ?? null) : null,
    });
  }

  private changeOf(plan: Plan, ended: boolean): MembershipChange {
    const offerKey = Object.values(CONTRACT_OFFER.prices).find(
      (price) => price.catalogPriceId === plan.sku
    )?.key;
    const status = ended ? 'ended' : STATUS_OF[plan.phase];
    return {
      provider: this.provider,
      customerId: plan.holder,
      subscriptionId: plan.ref,
      offerPriceKey: offerKey ?? null,
      membership: {
        status,
        periodEndMs: plan.stoppedAt ?? plan.paidThrough,
        endsAtPeriodEnd: status !== 'ended' && plan.phase === 'stopping',
      },
    };
  }
}

type OtherEvent = { readonly topic: string; readonly ref: string };

function isOtherEvent(value: unknown): value is OtherEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    'topic' in value &&
    typeof value.topic === 'string' &&
    'ref' in value &&
    typeof value.ref === 'string'
  );
}

function parseOtherEvent(rawBody: string): OtherEvent {
  const event: unknown = JSON.parse(rawBody);
  if (!isOtherEvent(event)) throw new Error('other provider: malformed event');
  return event;
}

function signatureHeader(signature: ContractSignature, body: string): Headers {
  const t =
    signature === 'stale' ? CONTRACT_NOW_MS - 3_600_000 : CONTRACT_NOW_MS;
  const secret = signature === 'wrong_secret' ? 'nope' : SECRET;
  const signed = signature === 'tampered' ? `${body} ` : body;
  return signature === 'missing'
    ? new Headers()
    : new Headers({
        'x-other-signature': `${String(t)}.${sign(secret, t, signed)}`,
      });
}

function planOf(subscription: ContractSubscription): Plan {
  const phase = PHASE_OF[subscription.situation];
  return {
    ref: subscription.id,
    holder: subscription.customerId,
    phase,
    sku:
      subscription.priceKey === null
        ? 'legacy_sku'
        : (CONTRACT_OFFER.prices[subscription.priceKey]?.catalogPriceId ?? ''),
    paidThrough: CONTRACT_PERIOD_END_MS,
    stoppedAt: phase === 'cut_short' ? CONTRACT_ENDED_AT_MS : null,
    buyer: subscription.accountId ?? null,
  };
}

function openOtherHarness(): Promise<MembershipBillingContractHarness> {
  const provider = openOtherProvider();
  return Promise.resolve({
    billing: new OtherProviderBilling(provider),
    setSubscription: (subscription) => {
      provider.plans.set(subscription.id, planOf(subscription));
    },
    setUnavailable: (unavailable) => {
      provider.down = unavailable;
    },
    callback: ({ subscriptionId, kind, signature }) => {
      const topic = kind === 'unrelated' ? 'receipt.sent' : `plan.${kind}`;
      const rawBody = JSON.stringify({ topic, ref: subscriptionId });
      return Promise.resolve({
        headers: signatureHeader(signature, rawBody),
        rawBody,
      });
    },
  });
}

describeMembershipBillingContract('a made-up provider', openOtherHarness);
