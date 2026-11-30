export const StripeSecretKeys = {
  secretKey: 'STRIPE_SECRET_KEY',
  publishableKey: 'STRIPE_PUBLISHABLE_KEY',
  webhookSecret: 'STRIPE_WEBHOOK_SECRET',
} as const;

export const StripeBindingKeys = {
  apiOrigin: 'STRIPE_API_ORIGIN',
} as const;
