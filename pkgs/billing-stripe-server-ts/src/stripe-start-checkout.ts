import { stripePaidCheckoutReturnUrl } from '@pkgs/billing-root-shared-ts/checkout-return';
import type {
  MembershipChange,
  StartCheckoutInput,
  StartCheckoutResult,
} from '@pkgs/billing-root-shared-ts/membership';
import type {
  OfferPriceSpec,
  PlusMembershipOffer,
} from '@pkgs/billing-root-shared-ts/offer';
import type Stripe from 'stripe';
import {
  liveStripeSubscription,
  reusableStripeCheckout,
} from './stripe-checkout-reuse';
import { STRIPE_ACCOUNT_METADATA_KEY } from './stripe-membership-listing';

async function createStripeCustomer(
  stripe: Stripe,
  input: StartCheckoutInput
): Promise<string> {
  const created = await stripe.customers.create(
    {
      ...(input.email === null ? {} : { email: input.email }),
      metadata: { accountId: input.accountId },
    },
    { idempotencyKey: `membership-customer:${input.accountId}` }
  );
  return created.id;
}

function defaultOfferPrice(offer: PlusMembershipOffer): OfferPriceSpec {
  const spec = offer.prices[offer.defaultPriceKey];
  if (spec === undefined)
    throw new Error(`stripe: no offer price for key ${offer.defaultPriceKey}`);
  return spec;
}

async function activePriceId(
  stripe: Stripe,
  spec: OfferPriceSpec
): Promise<string> {
  const prices = await stripe.prices.list({
    lookup_keys: [spec.catalogPriceId],
    active: true,
    limit: 1,
  });
  const price = prices.data[0];
  if (price === undefined)
    throw new Error(
      `stripe: no active price for lookup key ${spec.catalogPriceId}`
    );
  return price.id;
}

async function createSubscriptionSession(
  stripe: Stripe,
  args: {
    readonly customer: string;
    readonly accountId: string;
    readonly returnUrl: string;
    readonly priceId: string;
    readonly trialPeriodDays: number | undefined;
    readonly generation: string;
  }
): Promise<string> {
  const trialDays = args.trialPeriodDays ?? 0;
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'subscription',
      customer: args.customer,
      client_reference_id: args.accountId,
      subscription_data: {
        metadata: { [STRIPE_ACCOUNT_METADATA_KEY]: args.accountId },
        ...(trialDays > 0 ? { trial_period_days: trialDays } : {}),
      },
      line_items: [{ price: args.priceId, quantity: 1 }],
      success_url: stripePaidCheckoutReturnUrl(args.returnUrl),
      cancel_url: args.returnUrl,
    },
    {
      idempotencyKey: `membership-checkout:${args.customer}:${args.generation}`,
    }
  );
  return session.url ?? '';
}

export async function startStripeCheckout(args: {
  readonly stripe: Stripe;
  readonly offer: PlusMembershipOffer;
  readonly input: StartCheckoutInput;
  readonly nowMs: number;
  readonly changeOf: (
    subscription: Record<string, unknown>
  ) => Promise<MembershipChange | null>;
}): Promise<StartCheckoutResult> {
  const { stripe, input, offer } = args;
  const customer =
    input.customerId ?? (await createStripeCustomer(stripe, input));
  const live = await liveStripeSubscription(stripe, customer);
  const change = live === null ? null : await args.changeOf(live);
  if (change !== null)
    return { kind: 'live_membership', customerId: customer, change };
  const checkout = await reusableStripeCheckout(stripe, {
    customer,
    returnUrl: input.returnUrl,
    nowMs: args.nowMs,
  });
  if (checkout.url !== null)
    return { kind: 'checkout', customerId: customer, url: checkout.url };
  const spec = defaultOfferPrice(offer);
  const url = await createSubscriptionSession(stripe, {
    customer,
    accountId: input.accountId,
    returnUrl: input.returnUrl,
    priceId: await activePriceId(stripe, spec),
    trialPeriodDays: spec.trialPeriodDays,
    generation: checkout.generation,
  });
  return { kind: 'checkout', customerId: customer, url };
}
