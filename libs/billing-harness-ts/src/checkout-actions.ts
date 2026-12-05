import { letTimePass } from '@libs/harness-ts/actions';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { HARNESS_LOAD_BALANCER_ID } from '@libs/harness-ts/load-balancer';
import { membershipStatusOf } from '@pkgs/billing-stripe-shared-ts/membership-status';
import {
  BILLING_WAIT_MS,
  backOnBilling,
  payOnCheckoutPage,
  pressBillingButton,
  releaseConfirmationLookups,
  STRIPE_PAGE,
} from './billing-gestures';
import {
  billingProviders,
  customerAt,
  subscriptionsEverywhere,
} from './billing-provider-driver';
import {
  billingButtonEnabled,
  billingTier,
  subscribeButtonPhase,
} from './billing-reads';

export async function onCheckout(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return await ui.get(STRIPE_PAGE.checkoutCard).isVisible();
}

export async function newestOpenCheckout(
  s: ProductHarness,
  accountId: string
): Promise<string | null> {
  const provider = billingProviders(s).checkout();
  const customer = await customerAt(s, accountId, provider);
  if (customer === null) return null;
  const open = await provider.stripe.checkout.sessions.list({
    customer,
    status: 'open',
    limit: 100,
  });
  const newest = [...open.data].sort((a, b) => b.created - a.created)[0];
  return newest?.id ?? null;
}

export const openCheckout = scenarioAction({
  name: 'openCheckout',
  act: async (s, actorId: string) => {
    await pressBillingButton(s, actorId, 'subscribe');
    await pollUntil(
      s,
      async () => ((await onCheckout(s, actorId)) ? true : null),
      { maxMs: BILLING_WAIT_MS, description: 'the provider checkout to open' }
    );
  },
});

export const goBackFromCheckout = scenarioAction({
  name: 'goBackFromCheckout',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui
      .get(STRIPE_PAGE.checkoutCancel)
      .tap({ timeoutMs: BILLING_WAIT_MS });
    await backOnBilling(s, actorId);
  },
});

export const payAtCheckoutUnconfirmed = scenarioAction({
  name: 'payAtCheckoutUnconfirmed',
  act: async (s, actorId: string) => {
    const provider = billingProviders(s).checkout();
    s.session.network.partition(provider.netNode, HARNESS_LOAD_BALANCER_ID);
    s.harness.partition(provider.netNode, HARNESS_LOAD_BALANCER_ID);
    await pressBillingButton(s, actorId, 'subscribe');
    await payOnCheckoutPage(s, actorId);
    await backOnBilling(s, actorId);
  },
});

const SUBSCRIBE_AGAIN_PATIENCE_MS = 5 * 60_000;
const SUBSCRIBE_AGAIN_HOP_MS = 30_000;
const SUBSCRIBE_AGAIN_HOPS = Math.ceil(
  SUBSCRIBE_AGAIN_PATIENCE_MS / SUBSCRIBE_AGAIN_HOP_MS
);

async function appKnowsTheMembership(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return (await billingTier(s, actorId)) === 'paid';
}

async function waitForSubscribeOffer(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  for (let hop = 0; hop < SUBSCRIBE_AGAIN_HOPS; hop += 1) {
    if (await billingButtonEnabled(s, actorId, 'subscribe')) return;
    if (await appKnowsTheMembership(s, actorId)) return;
    await Promise.resolve(letTimePass.act(s, SUBSCRIBE_AGAIN_HOP_MS));
  }
}

export const trySubscribingAgain = scenarioAction({
  name: 'trySubscribingAgain',
  act: async (s, actorId: string) => {
    releaseConfirmationLookups(s);
    await waitForSubscribeOffer(s, actorId);
    if (await appKnowsTheMembership(s, actorId)) return;
    await pressBillingButton(s, actorId, 'subscribe');
    const outcome = await pollUntil(
      s,
      async () => {
        if (await onCheckout(s, actorId)) return 'checkout';
        if ((await subscribeButtonPhase(s, actorId)) === 'error') {
          return 'refused';
        }
        return (await appKnowsTheMembership(s, actorId)) ? 'refused' : null;
      },
      {
        maxMs: BILLING_WAIT_MS,
        description: 'a checkout to open or subscribing to be refused',
      }
    );
    if (outcome === 'refused') return;
    await payOnCheckoutPage(s, actorId);
    await backOnBilling(s, actorId);
  },
});

export async function checkoutTakesPayment(
  s: ProductHarness,
  checkoutId: string
): Promise<boolean> {
  for (const provider of billingProviders(s).all()) {
    const found = await provider.stripe.checkout.sessions
      .retrieve(checkoutId)
      .catch(() => null);
    if (found !== null) return found.status === 'open';
  }
  throw new Error(`billing: no provider holds checkout ${checkoutId}`);
}

export async function membershipsCharged(
  s: ProductHarness,
  accountId: string
): Promise<number> {
  const everywhere = await subscriptionsEverywhere(s, accountId);
  return everywhere
    .flatMap((at) => at.subscriptions)
    .filter((sub) => membershipStatusOf(sub.status) !== 'ended').length;
}

export const CHECKOUT_HARNESS_ACTIONS = [
  openCheckout,
  goBackFromCheckout,
  payAtCheckoutUnconfirmed,
  trySubscribingAgain,
];
