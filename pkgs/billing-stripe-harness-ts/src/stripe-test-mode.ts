import {
  createRuntime,
  type StripeRuntime,
  type StripeRuntimeOptions,
  type StripeWebhookEvent,
} from '@crvouga/mockingbird-service-stripe';
import { createStripeClient } from '@pkgs/billing-stripe-server-ts/stripe-membership';
import Stripe from 'stripe';

const ACCOUNT = 'acct_test_mode';

export type StripeTestModeFetch = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type PinnedSubscription = {
  readonly id: string;
  readonly customer: string;
  readonly status: string;
  readonly cancelAtPeriodEnd: boolean;
  readonly currentPeriodEndS: number;
  readonly endedAtS: number | null;
  readonly lookupKey: string;
  readonly accountId?: string;
};

type Clock = NonNullable<StripeRuntimeOptions['clock']>;

const SUBSCRIPTION_STATUSES = [
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'unpaid',
  'paused',
] as const;

type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

function subscriptionStatusOf(status: string): SubscriptionStatus {
  const match = SUBSCRIPTION_STATUSES.find((known) => known === status);
  if (match === undefined) {
    throw new Error(`stripe test mode: unknown subscription status ${status}`);
  }
  return match;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function eventObjectId(body: string): unknown {
  const parsed: unknown = JSON.parse(body);
  if (!isRecord(parsed) || !isRecord(parsed['data'])) return undefined;
  const object = parsed['data']['object'];
  return isRecord(object) ? object['id'] : undefined;
}

function fixedClock(startMs: number): Clock {
  let now = startMs;
  return {
    now: () => now,
    set: (ms) => {
      now = ms;
    },
    advance: (ms) => {
      now += ms;
    },
    freeze: () => undefined,
    unfreeze: () => undefined,
    reset: () => {
      now = startMs;
    },
    state: () => ({ now, frozen: true, offsetMs: 0 }),
  };
}

export class StripeTestMode {
  readonly origin = 'http://stripe.test';
  readonly secretKey = 'sk_test_test_mode';
  readonly webhookSecret = 'whsec_test_mode';
  down = false;
  readonly runtime: StripeRuntime;
  readonly stripe: Stripe;
  private readonly clock: Clock;
  private readonly events: StripeWebhookEvent[] = [];
  private seq = 0;

  constructor(options: { readonly nowMs: number }) {
    this.clock = fixedClock(options.nowMs);
    this.runtime = createRuntime({
      clock: this.clock,
      accounts: [{ id: ACCOUNT, keys: [this.secretKey] }],
      onWebhook: (event) => this.events.push(event),
    });
    this.stripe = createStripeClient(this.secretKey, {
      origin: this.origin,
      fetch: this.fetch,
    });
  }

  readonly fetch: StripeTestModeFetch = async (input, init) => {
    const request = new Request(input, init);
    if (this.down) {
      return Response.json(
        { error: { type: 'api_error', message: 'Stripe unavailable' } },
        { status: 500, headers: { 'stripe-should-retry': 'false' } }
      );
    }
    return await this.runtime.fetch(request);
  };

  now(): number {
    return this.clock.now();
  }

  advance(ms: number): void {
    this.clock.advance(ms);
    this.runtime.tick();
  }

  async completeCheckout(id: string, card = '4242424242424242'): Promise<void> {
    const response = await this.runtime.fetch(
      new Request(`${this.origin}/__admin/checkout/sessions/${id}/complete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ card }),
      })
    );
    if (!response.ok) {
      throw new Error(
        `checkout ${id} → ${String(response.status)}: ${await response.text()}`
      );
    }
  }

  async seedPrices(lookupKeys: readonly string[]): Promise<void> {
    const product = await this.stripe.products.create({ name: 'Plus' });
    for (const lookupKey of lookupKeys) {
      await this.stripe.prices.create({
        product: product.id,
        currency: 'usd',
        unit_amount: 700,
        recurring: { interval: 'month' },
        lookup_key: lookupKey,
      });
    }
  }

  async putSubscription(subscription: PinnedSubscription): Promise<void> {
    const prices = await this.stripe.prices.list({
      lookup_keys: [subscription.lookupKey],
      limit: 1,
    });
    const price =
      prices.data[0]?.id ?? (await this.createPrice(subscription.lookupKey)).id;
    const account = this.runtime.instance().scopeFor(ACCOUNT).account;
    const itemId = `si_${subscription.id}`;
    const nowS = Math.floor(this.now() / 1000);
    const item = {
      id: itemId,
      created: nowS,
      metadata: {},
      price,
      quantity: 1,
      subscription: subscription.id,
    };
    const record = buildSubscriptionRecord(subscription, itemId, nowS);
    this.ensureCustomer(subscription.customer);
    if (account.subscriptionItems.has(itemId)) {
      account.subscriptionItems.update(itemId, item);
    } else {
      account.subscriptionItems.insert(itemId, item);
    }
    if (account.subscriptions.has(subscription.id)) {
      account.subscriptions.update(subscription.id, record);
    } else {
      account.subscriptions.insert(subscription.id, record);
    }
  }

  private ensureCustomer(id: string): void {
    const account = this.runtime.instance().scopeFor(ACCOUNT).account;
    if (account.customers.has(id)) return;
    account.customers.insert(id, {
      kind: 'live',
      customer: {
        id,
        address: null,
        balance: 0,
        created: Math.floor(this.now() / 1000),
        currency: null,
        description: null,
        email: null,
        invoice_prefix: id.slice(4, 12).toUpperCase(),
        invoice_settings: {
          custom_fields: null,
          default_payment_method: null,
          footer: null,
          rendering_options: null,
        },
        metadata: {},
        name: null,
        phone: null,
        preferred_locales: [],
        shipping: null,
        tax_exempt: 'none',
        test_clock: null,
      },
    });
  }

  private async createPrice(lookupKey: string): Promise<Stripe.Price> {
    return await this.stripe.prices.create({
      product_data: { name: lookupKey },
      currency: 'usd',
      unit_amount: 700,
      recurring: { interval: 'month' },
      lookup_key: lookupKey,
    });
  }

  sent(): readonly StripeWebhookEvent[] {
    return this.events;
  }

  lastSent(type: string, id: string): StripeWebhookEvent {
    const found = this.events.findLast(
      (event) => event.type === type && eventObjectId(event.body) === id
    );
    if (found === undefined)
      throw new Error(`Stripe sent no ${type} for ${id}`);
    return found;
  }

  async signed(args: {
    readonly rawBody: string;
    readonly timestampS: number;
    readonly secret?: string;
    readonly tamper?: boolean;
  }): Promise<{ readonly headers: Headers; readonly rawBody: string }> {
    const header = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: args.tamper === true ? `${args.rawBody} ` : args.rawBody,
      secret: args.secret ?? this.webhookSecret,
      timestamp: args.timestampS,
    });
    return {
      headers: new Headers({ 'stripe-signature': header }),
      rawBody: args.rawBody,
    };
  }

  async webhook(args: {
    readonly type: string;
    readonly subscriptionId: string;
    readonly timestampS: number;
    readonly secret?: string;
    readonly tamper?: boolean;
  }): Promise<{ readonly headers: Headers; readonly rawBody: string }> {
    const object = await this.stripe.subscriptions
      .retrieve(args.subscriptionId)
      .catch(() => ({ id: args.subscriptionId }));
    this.seq += 1;
    const rawBody = JSON.stringify({
      id: `evt_test_mode_${String(this.seq)}`,
      object: 'event',
      type: args.type,
      data: { object },
    });
    return await this.signed({ ...args, rawBody });
  }
}

function buildSubscriptionRecord(
  subscription: PinnedSubscription,
  itemId: string,
  nowS: number
) {
  return {
    id: subscription.id,
    cancel_at: subscription.cancelAtPeriodEnd
      ? subscription.currentPeriodEndS
      : null,
    cancel_at_period_end: subscription.cancelAtPeriodEnd,
    canceled_at: subscription.endedAtS,
    collection_method: 'charge_automatically' as const,
    created: nowS,
    currency: 'usd',
    customer: subscription.customer,
    days_until_due: null,
    default_payment_method: null,
    discount_ids: [],
    ended_at: subscription.endedAtS,
    item_ids: [itemId],
    latest_invoice: null,
    metadata:
      subscription.accountId === undefined
        ? {}
        : { accountId: subscription.accountId },
    pause_collection: null,
    schedule: null,
    start_date: nowS,
    status: subscriptionStatusOf(subscription.status),
    trial_end: null,
    trial_start: null,
    current_period_start: nowS,
    current_period_end: subscription.currentPeriodEndS,
  };
}
