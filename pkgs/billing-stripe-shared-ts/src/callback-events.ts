export const STRIPE_MEMBERSHIP_CALLBACK_EVENTS: Readonly<Record<string, true>> =
  {
    'customer.subscription.created': true,
    'customer.subscription.updated': true,
    'customer.subscription.deleted': true,
    'customer.subscription.paused': true,
    'customer.subscription.resumed': true,
    'charge.refunded': true,
    'charge.succeeded': true,
  };
