import type Stripe from 'stripe';

export const STRIPE_MEMBERSHIP_CALLBACK_EVENT_TYPES = [
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'charge.refunded',
  'charge.succeeded',
] as const satisfies readonly Stripe.WebhookEndpointCreateParams.EnabledEvent[];

export const STRIPE_MEMBERSHIP_CALLBACK_EVENTS: Readonly<Record<string, true>> =
  Object.fromEntries(
    STRIPE_MEMBERSHIP_CALLBACK_EVENT_TYPES.map((type) => [type, true] as const)
  );
