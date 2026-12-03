export const CHECKOUT_RETURN_PARAM = 'checkout';
export const CHECKOUT_RETURN_PAID = 'paid';

export const CHECKOUT_SESSION_PARAM = 'session_id';

const STRIPE_SESSION_TOKEN = '{CHECKOUT_SESSION_ID}';

export function paidCheckoutReturnUrl(returnUrl: string): string {
  const url = new URL(returnUrl);
  url.searchParams.set(CHECKOUT_RETURN_PARAM, CHECKOUT_RETURN_PAID);
  return url.toString();
}

export function stripePaidCheckoutReturnUrl(returnUrl: string): string {
  const marked = paidCheckoutReturnUrl(returnUrl);
  const join = marked.includes('?') ? '&' : '?';
  return `${marked}${join}${CHECKOUT_SESSION_PARAM}=${STRIPE_SESSION_TOKEN}`;
}

export function isPaidCheckoutReturn(value: string | undefined): boolean {
  return value === CHECKOUT_RETURN_PAID;
}
