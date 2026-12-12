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
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import type { NotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type Stripe from 'stripe';

import { createStripeWebhookRelay } from './billing-webhooks';
import { requestHref } from './http-request';
import type { HarnessNet } from './net';

export const HARNESS_BILLING_ID = 'billing';

const LIFECYCLE_TICK_MS = 60_000;

const APP_SERVER_CALLER_HEADER = 'x-harness-billing-caller';

const APP_SERVER_CALLER = 'app-server';

export type HarnessBillingFault =
  | { readonly kind: 'unavailable'; readonly forMs: number }
  | { readonly kind: 'rate-limited'; readonly forMs: number }
  | { readonly kind: 'response-lost'; readonly forMs: number };

const PROVIDER_FAULT_ANSWERS: Readonly<
  Record<HarnessBillingFault['kind'], Readonly<Record<string, unknown>>>
> = {
  unavailable: {
    status: 503,
    headers: { 'stripe-should-retry': 'false' },
    body: {
      error: { type: 'api_error', message: 'The provider is unavailable.' },
    },
  },
  'rate-limited': {
    status: 429,
    headers: { 'stripe-should-retry': 'false' },
    body: {
      error: { type: 'rate_limit_error', message: 'Too many requests.' },
    },
  },
  'response-lost': { method: 'POST', truncate: 0 },
};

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
  advanceSubscriptionClock?(
    subscription: Stripe.Subscription,
    targetMs: number
  ): Promise<void>;
  endSubscriptionTrial?(subscription: Stripe.Subscription): Promise<void>;
  resendEvent(eventId: string): void;
  injectFault(fault: HarnessBillingFault): Promise<void>;
  clearFaults(): Promise<void>;
};

export type StackBillingTarget = {
  readonly origin: string;
  readonly stripe: Stripe;
  readonly secretKey: string;
};

export type BillingProviderStorage = NonNullable<
  StripeRuntimeOptions['sqlite']
>;

type ProviderDeps = {
  readonly openStorage?: () => BillingProviderStorage;
  readonly offer: PlusMembershipOffer;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly toApi: (netNode: string) => ServerHttp;
  readonly notifications: NotificationGate;
};

type ProviderNode = {
  readonly provider: HarnessBillingProvider;
  settled(): Promise<void>;
  dispose(): void;
};

function providerAdmin(provider: {
  readonly id: string;
  readonly origin: string;
  readonly fetch: ServerHttp;
}): (path: string, method: string, body?: unknown) => Promise<void> {
  return async (path, method, body) => {
    const response = await provider.fetch(
      `${provider.origin}/__admin/${path}`,
      {
        method,
        headers: { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }
    );
    if (!response.ok) {
      throw new Error(
        `billing: ${provider.id} ${method} ${path} → ${String(response.status)}: ${await response.text()}`
      );
    }
    await response.body?.cancel();
  };
}

function createProviderRuntime(
  deps: ProviderDeps,
  netNode: string,
  secretKey: string,
  clock: ReturnType<typeof providerClock>
) {
  const relay = createStripeWebhookRelay({
    endpoints: () => runtime.instance().apiWebhookEndpoints(),
    send: (input, init) => deps.toApi(netNode)(input, init),
    clock: deps.clock,
    timers: deps.timers,
    notifications: deps.notifications,
  });
  const runtime: StripeRuntime = createRuntime({
    ...(deps.openStorage ? { sqlite: deps.openStorage() } : {}),
    clock,
    accounts: [
      { id: `acct_${netNode.replaceAll('-', '_')}`, keys: [secretKey] },
    ],
    webhooks: { retryDelaysMs: [] },
    onWebhook: (event) => relay.publish(event),
  });
  return { runtime, relay };
}

async function reconcileProvider(
  deps: ProviderDeps,
  target: {
    readonly id: string;
    readonly origin: string;
    readonly secretKey: string;
    readonly runtime: StripeRuntime;
    readonly fetch: ServerHttp;
  }
): Promise<{
  readonly stripe: ReturnType<typeof createStripeClient>;
  readonly webhookSecret: string;
}> {
  const { id, origin, secretKey, runtime, fetch } = target;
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
  return { stripe, webhookSecret: endpoint.secret };
}

function providerTimeControls(
  clock: ReturnType<typeof providerClock>,
  admin: ReturnType<typeof providerAdmin>
): Pick<
  HarnessBillingProvider,
  'now' | 'advanceClock' | 'advanceSubscriptionClock' | 'endSubscriptionTrial'
> {
  const advanceTo = async (targetMs: number) => {
    const ahead = targetMs - clock.now();
    if (ahead > 0) await admin('clock', 'POST', { advance: ahead });
  };
  return {
    now: () => clock.now(),
    advanceClock: (ms) => admin('clock', 'POST', { advance: ms }),
    advanceSubscriptionClock: (_subscription, targetMs) => advanceTo(targetMs),
    endSubscriptionTrial: (subscription) =>
      advanceTo(
        (subscription.items.data[0]?.current_period_end ?? 0) * 1000 + 1000
      ),
  };
}

async function bootProvider(
  deps: ProviderDeps,
  id: string
): Promise<ProviderNode> {
  const origin = harnessBillingOrigin(id);
  const netNode = netNodeOf(id);
  const secretKey = secretKeyOf(id);
  const clock = providerClock(deps.clock);
  const { runtime, relay } = createProviderRuntime(
    deps,
    netNode,
    secretKey,
    clock
  );
  const fetch: ServerHttp = async (input, init) =>
    await runtime.fetch(new Request(requestHref(input), init));
  const { stripe, webhookSecret } = await reconcileProvider(deps, {
    id,
    origin,
    secretKey,
    runtime,
    fetch,
  });
  const admin = providerAdmin({ id, origin, fetch });
  const ticker = deps.timers.setInterval(
    () => runtime.tick(),
    LIFECYCLE_TICK_MS
  );
  const provider: HarnessBillingProvider = {
    id,
    offer: deps.offer,
    origin,
    secretKey,
    webhookSecret,
    netNode,
    fetch,
    stripe,
    ...providerTimeControls(clock, admin),
    resendEvent: (eventId) => relay.resend(eventId),
    injectFault: (fault) =>
      admin('faults', 'POST', {
        ...PROVIDER_FAULT_ANSWERS[fault.kind],
        requestHeaders: { [APP_SERVER_CALLER_HEADER]: APP_SERVER_CALLER },
        until: `${String(fault.forMs)}ms`,
      }),
    clearFaults: () => admin('faults', 'DELETE'),
  };
  return {
    provider,
    settled: () => relay.settled(),
    dispose: () => {
      deps.timers.clearInterval(ticker);
      relay.dispose();
      runtime.stop();
    },
  };
}

async function advanceStackSubscriptionClock(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  targetMs: number
): Promise<void> {
  const clock = subscription.test_clock;
  if (clock === null) {
    throw new Error(
      'Advancing time on a shared Stripe account requires a customer test clock'
    );
  }
  await stripe.testHelpers.testClocks.advance(
    typeof clock === 'string' ? clock : clock.id,
    { frozen_time: Math.floor(targetMs / 1000) }
  );
}

function bootStackProvider(
  deps: ProviderDeps,
  id: string,
  target: StackBillingTarget
): ProviderNode {
  const provider: HarnessBillingProvider = {
    id,
    offer: deps.offer,
    origin: target.origin,
    secretKey: target.secretKey,
    webhookSecret: '',
    netNode: netNodeOf(id),
    fetch: () =>
      Promise.reject(
        hostLimit('stack billing does not expose raw in-process Stripe fetch')
      ),
    stripe: target.stripe,
    now: () => deps.clock.now(),
    advanceClock: () =>
      Promise.reject(
        hostLimit(
          'stack billing advances time per customer test clock, not globally'
        )
      ),
    advanceSubscriptionClock: (subscription, targetMs) =>
      advanceStackSubscriptionClock(target.stripe, subscription, targetMs),
    endSubscriptionTrial: async (subscription) => {
      await target.stripe.subscriptions.update(subscription.id, {
        trial_end: 'now',
      });
    },
    resendEvent: () => {
      throw hostLimit(
        'stack billing cannot resend webhook events from an in-process relay'
      );
    },
    injectFault: () =>
      Promise.reject(
        hostLimit('stack billing cannot inject in-process provider faults')
      ),
    clearFaults: () => Promise.resolve(),
  };
  return {
    provider,
    settled: () => Promise.resolve(),
    dispose: () => undefined,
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
  settled(): Promise<void>;
  dispose(): Promise<void>;
};

export async function openHarnessBillingProviders(args: {
  readonly openStorage?: () => BillingProviderStorage;
  readonly offer: PlusMembershipOffer | undefined;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly toApi: (netNode: string) => ServerHttp;
  readonly notifications: NotificationGate;
  readonly stackBilling?: StackBillingTarget;
}): Promise<HarnessBillingProviders | null> {
  const offer = args.offer;
  if (offer === undefined) return null;
  const deps: ProviderDeps = { ...args, offer };
  const first =
    args.stackBilling !== undefined
      ? bootStackProvider(
          deps,
          HARNESS_FIRST_BILLING_PROVIDER,
          args.stackBilling
        )
      : await bootProvider(deps, HARNESS_FIRST_BILLING_PROVIDER);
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
    async settled() {
      await Promise.all([...nodes.values()].map((n) => n.settled()));
    },
    dispose() {
      for (const n of nodes.values()) n.dispose();
      return Promise.resolve();
    },
  };
}

function fromAppServer(inner: ServerHttp): ServerHttp {
  return async (input, init) => {
    const request = new Request(
      input instanceof Request ? input : requestHref(input),
      init
    );
    request.headers.set(APP_SERVER_CALLER_HEADER, APP_SERVER_CALLER);
    const bodiless = request.method === 'GET' || request.method === 'HEAD';
    return await inner(request.url, {
      method: request.method,
      headers: request.headers,
      signal: request.signal,
      ...(bodiless ? {} : { body: await request.arrayBuffer() }),
    });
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
        maxNetworkRetries: 0,
        fetch: fromAppServer(
          harnessBillingFetchFrom({
            billing: node,
            net: args.net,
            from: args.from,
          })
        ),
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
