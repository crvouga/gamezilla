import {
  createRuntime,
  type StripeRuntime,
  type StripeRuntimeOptions,
} from '@crvouga/mockingbird-service-stripe';
import {
  HARNESS_BILLING_SECRET_KEY,
  HARNESS_FIRST_BILLING_PROVIDER,
  HARNESS_SERVER_URL,
  harnessBillingOrigin,
} from '@libs/sub-shared-ts/harness-constants';
import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import type { PlusMembershipOffer } from '@pkgs/billing-root-shared-ts/offer';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import {
  createMembershipProviders,
  membershipCallbackPath,
} from '@pkgs/billing-root-shared-ts/providers';
import type { StripeMembershipBilling } from '@pkgs/billing-stripe-server-ts/stripe-membership';
import {
  createStripeClient,
  createStripeMembershipBilling,
} from '@pkgs/billing-stripe-server-ts/stripe-membership';
import { reconcileStripeOffer } from '@pkgs/billing-stripe-shared-ts/offer-reconcile';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type Stripe from 'stripe';

import { createStripeWebhookRelay } from './billing-webhooks';
import { requestHref } from './http-request';
import type { HarnessNet } from './net';

export const HARNESS_BILLING_ID = 'billing';

const LIFECYCLE_TICK_MS = 60_000;

function netNodeOf(provider: string): string {
  return provider === HARNESS_FIRST_BILLING_PROVIDER
    ? HARNESS_BILLING_ID
    : `${HARNESS_BILLING_ID}-${provider}`;
}

function secretKeyOf(provider: string): string {
  return provider === HARNESS_FIRST_BILLING_PROVIDER
    ? HARNESS_BILLING_SECRET_KEY
    : `${HARNESS_BILLING_SECRET_KEY}_${provider.replaceAll('-', '_')}`;
}

type ProviderClock = NonNullable<StripeRuntimeOptions['clock']>;

function providerClock(app: Clock): ProviderClock {
  let aheadMs = 0;
  const now = (): number => app.now() + aheadMs;
  return {
    now,
    set: (ms) => {
      aheadMs = Math.max(0, ms - app.now());
    },
    advance: (ms) => {
      aheadMs = Math.max(0, aheadMs + ms);
    },
    freeze: () => undefined,
    unfreeze: () => undefined,
    reset: () => {
      aheadMs = 0;
    },
    state: () => ({ now: now(), frozen: false, offsetMs: aheadMs }),
  };
}

export type HarnessBillingProvider = {
  readonly id: string;
  readonly offer: PlusMembershipOffer;
  readonly origin: string;
  readonly secretKey: string;
  readonly webhookSecret: string;
  readonly netNode: string;
  readonly fetch: ServerHttp;
  readonly stripe: Stripe;
  now(): number;
  advanceClock(ms: number): Promise<void>;
  resendEvent(eventId: string): void;
};

type ProviderDeps = {
  readonly offer: PlusMembershipOffer;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly toApi: (netNode: string) => ServerHttp;
};

type ProviderNode = {
  readonly provider: HarnessBillingProvider;
  dispose(): void;
};

async function bootProvider(
  deps: ProviderDeps,
  id: string
): Promise<ProviderNode> {
  const origin = harnessBillingOrigin(id);
  const netNode = netNodeOf(id);
  const secretKey = secretKeyOf(id);
  const clock = providerClock(deps.clock);
  const relay = createStripeWebhookRelay({
    endpoints: () => runtime.instance().apiWebhookEndpoints(),
    send: (input, init) => deps.toApi(netNode)(input, init),
    clock: deps.clock,
    timers: deps.timers,
  });
  const runtime: StripeRuntime = createRuntime({
    clock,
    accounts: [
      { id: `acct_${netNode.replaceAll('-', '_')}`, keys: [secretKey] },
    ],
    webhooks: { retryDelaysMs: [] },
    onWebhook: (event) => relay.publish(event),
  });
  const fetch: ServerHttp = async (input, init) =>
    await runtime.fetch(new Request(requestHref(input), init));
  const stripe = createStripeClient(secretKey, { origin, fetch });
  await reconcileStripeOffer(
    stripe,
    deps.offer,
    {
      callbackUrl: `${HARNESS_SERVER_URL}${membershipCallbackPath(deps.offer, id)}`,
    },
    createNoopLogger()
  );
  const endpoint = runtime.instance().apiWebhookEndpoints()[0];
  if (endpoint === undefined) {
    throw new Error(`billing: ${id} has no webhook endpoint after reconcile`);
  }
  const ticker = deps.timers.setInterval(
    () => runtime.tick(),
    LIFECYCLE_TICK_MS
  );
  const provider: HarnessBillingProvider = {
    id,
    offer: deps.offer,
    origin,
    secretKey,
    webhookSecret: endpoint.secret,
    netNode,
    fetch,
    stripe,
    now: () => clock.now(),
    advanceClock: async (ms) => {
      const response = await fetch(`${origin}/__admin/clock`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ advance: ms }),
      });
      if (!response.ok) {
        throw new Error(
          `billing: ${id} clock advance → ${String(response.status)}: ${await response.text()}`
        );
      }
    },
    resendEvent: (eventId) => relay.resend(eventId),
  };
  return {
    provider,
    dispose: () => {
      deps.timers.clearInterval(ticker);
      relay.dispose();
      runtime.stop();
    },
  };
}

export function harnessBillingFetchFrom(args: {
  readonly billing: HarnessBillingProvider;
  readonly net: HarnessNet;
  readonly from: string;
}): ServerHttp {
  return args.net.wrapHop(args.from, args.billing.netNode, args.billing.fetch);
}

export type HarnessBillingProviders = {
  readonly offer: PlusMembershipOffer;
  all(): readonly HarnessBillingProvider[];
  get(id: string): HarnessBillingProvider | undefined;
  checkout(): HarnessBillingProvider;
  at(href: string): HarnessBillingProvider | undefined;
  switchCheckout(id: string): Promise<HarnessBillingProvider>;
  dispose(): Promise<void>;
};

export async function openHarnessBillingProviders(args: {
  readonly offer: PlusMembershipOffer | undefined;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly toApi: (netNode: string) => ServerHttp;
}): Promise<HarnessBillingProviders | null> {
  const offer = args.offer;
  if (offer === undefined) return null;
  const deps: ProviderDeps = { ...args, offer };
  const first = await bootProvider(deps, HARNESS_FIRST_BILLING_PROVIDER);
  const nodes = new Map([[first.provider.id, first]]);
  let checkoutId = first.provider.id;
  const providers = () => [...nodes.values()].map((n) => n.provider);
  const get = (id: string) => nodes.get(id)?.provider;
  return {
    offer,
    all: providers,
    get,
    checkout: () => {
      const provider = get(checkoutId);
      if (provider === undefined) {
        throw new Error(`billing: checkout provider ${checkoutId} not booted`);
      }
      return provider;
    },
    at: (href) =>
      providers().find(
        (p) => href === p.origin || href.startsWith(`${p.origin}/`)
      ),
    async switchCheckout(id) {
      if (!nodes.has(id)) nodes.set(id, await bootProvider(deps, id));
      checkoutId = id;
      const provider = get(id);
      if (provider === undefined) throw new Error(`billing: no ${id}`);
      return provider;
    },
    dispose() {
      for (const n of nodes.values()) n.dispose();
      return Promise.resolve();
    },
  };
}

export function harnessMembershipBilling(args: {
  readonly billing: HarnessBillingProviders | null;
  readonly net: HarnessNet;
  readonly from: string;
  readonly clock: Clock;
}): MembershipProviders | null {
  const billing = args.billing;
  if (billing === null) return null;
  const adapters = new Map<string, StripeMembershipBilling>();
  const adapterOf = (node: HarnessBillingProvider): StripeMembershipBilling => {
    const known = adapters.get(node.id);
    if (known !== undefined) return known;
    const adapter = createStripeMembershipBilling({
      provider: node.id,
      secretKey: node.secretKey,
      webhookSecret: node.webhookSecret,
      offer: billing.offer,
      now: () => args.clock.now(),
      transport: {
        origin: node.origin,
        fetch: harnessBillingFetchFrom({
          billing: node,
          net: args.net,
          from: args.from,
        }),
      },
    });
    adapters.set(node.id, adapter);
    return adapter;
  };
  const current = (): MembershipProviders =>
    createMembershipProviders({
      all: billing.all().map(adapterOf),
      checkout: billing.checkout().id,
    });
  return {
    get checkout() {
      return current().checkout;
    },
    get byId() {
      return current().byId;
    },
  };
}
