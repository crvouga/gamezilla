/**
 * How a person who paid at checkout comes back marked as having paid.
 *
 * Checkout leaves for the provider's hosted page, so whatever the app knew
 * before is gone when the person returns. Paying and leaving return to the
 * same screen; only the paid return carries this mark, so the screen can say
 * the payment is being confirmed — instead of offering a second checkout —
 * until the provider's news about the new membership arrives.
 *
 * A provider that sets its success address per checkout sends the paid
 * return to {@link paidCheckoutReturnUrl}; one whose success address is
 * configured at the provider is configured with that address.
 */

/** The query parameter the paid return carries, and its value. */
export const CHECKOUT_RETURN_PARAM = 'checkout';
export const CHECKOUT_RETURN_PAID = 'paid';

/**
 * The checkout the provider fills in on a paid return. A provider that
 * cannot name the checkout omits it; the app then waits for its news.
 */
export const CHECKOUT_SESSION_PARAM = 'session_id';

/** Stripe's success-url token, left literal so Stripe replaces it. */
const STRIPE_SESSION_TOKEN = '{CHECKOUT_SESSION_ID}';

/** `returnUrl`, marked as the return of a person who paid. */
export function paidCheckoutReturnUrl(returnUrl: string): string {
  const url = new URL(returnUrl);
  url.searchParams.set(CHECKOUT_RETURN_PARAM, CHECKOUT_RETURN_PAID);
  return url.toString();
}

/**
 * The success address Stripe is given: the paid return, plus the checkout
 * id Stripe substitutes. The token is appended raw — `URLSearchParams`
 * would encode its braces, and Stripe would not replace it.
 */
export function stripePaidCheckoutReturnUrl(returnUrl: string): string {
  const marked = paidCheckoutReturnUrl(returnUrl);
  const join = marked.includes('?') ? '&' : '?';
  return `${marked}${join}${CHECKOUT_SESSION_PARAM}=${STRIPE_SESSION_TOKEN}`;
}

/** Whether a return address's query value says the person paid. */
export function isPaidCheckoutReturn(value: string | undefined): boolean {
  return value === CHECKOUT_RETURN_PAID;
}
