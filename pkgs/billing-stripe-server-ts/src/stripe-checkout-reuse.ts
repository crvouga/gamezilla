import { stripePaidCheckoutReturnUrl } from '@pkgs/billing-root-shared-ts/checkout-return';
import { isMembershipLive } from '@pkgs/billing-root-shared-ts/precedence';
import { membershipStatusOf } from '@pkgs/billing-stripe-shared-ts/membership-status';
import type Stripe from 'stripe';

const CHECKOUT_REUSE_MARGIN_S = 10 * 60;

export async function liveStripeSubscription(
  stripe: Stripe,
  customer: string
): Promise<Record<string, unknown> | null> {
  for await (const subscription of stripe.subscriptions.list({
    customer,
    limit: 100,
  })) {
    if (isMembershipLive(membershipStatusOf(subscription.status))) {
      return { ...subscription };
    }
  }
  return null;
}

export async function reusableStripeCheckout(
  stripe: Stripe,
  args: {
    readonly customer: string;
    readonly returnUrl: string;
    readonly nowMs: number;
  }
): Promise<{ readonly url: string | null; readonly generation: string }> {
  const sessions: Stripe.Checkout.Session[] = [];
  for await (const session of stripe.checkout.sessions.list({
    customer: args.customer,
    limit: 100,
  })) {
    if (session.mode === 'subscription') sessions.push(session);
  }
  const open = sessions.filter((session) => session.status === 'open');
  const nowS = args.nowMs / 1000;
  const successUrl = stripePaidCheckoutReturnUrl(args.returnUrl);
  const reusable = [...open]
    .sort((a, b) => b.created - a.created)
    .find(
      (session) =>
        session.mode === 'subscription' &&
        session.success_url === successUrl &&
        (session.url ?? '').length > 0 &&
        session.expires_at - CHECKOUT_REUSE_MARGIN_S > nowS
    );
  for (const session of open) {
    if (session.id !== reusable?.id) {
      await stripe.checkout.sessions.expire(session.id);
    }
  }
  return { url: reusable?.url ?? null, generation: sessions[0]?.id ?? 'first' };
}

export async function expireStripeCheckouts(
  stripe: Stripe,
  customer: string
): Promise<void> {
  const open: string[] = [];
  for await (const session of stripe.checkout.sessions.list({
    customer,
    status: 'open',
    limit: 100,
  })) {
    if (session.mode === 'subscription') open.push(session.id);
  }
  for (const id of open) await stripe.checkout.sessions.expire(id);
}
