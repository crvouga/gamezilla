export const BILLING_CUSTOMER_LINK_PREFIX = 'billing:' as const;

export function billingCustomerLinkProvider(provider: string): string {
  return `${BILLING_CUSTOMER_LINK_PREFIX}${provider}`;
}
