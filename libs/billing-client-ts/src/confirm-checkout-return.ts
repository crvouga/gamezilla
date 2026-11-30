/**
 * A paid return that names its checkout asks the app to project that
 * membership now. The screen then refreshes so Plus shows without waiting
 * for the provider's news. A return that names no checkout, or a provider
 * that cannot be asked, leaves the existing wait in place.
 */

import { CHECKOUT_SESSION_PARAM } from '@pkgs/billing-root-shared-ts/checkout-return';

export type ConfirmCheckoutReturnDeps = {
  /** Query values on the paid return. */
  readonly params: Readonly<Record<string, string | undefined>>;
  /** Posts the checkout id; resolves `true` when the membership was written. */
  readonly confirm: (sessionId: string) => Promise<boolean>;
  /** Fetch this person's membership again. */
  readonly refresh: () => void;
};

/** The checkout id a paid return carries, or `null` when it names none. */
export function checkoutSessionId(
  params: Readonly<Record<string, string | undefined>>
): string | null {
  const id = params[CHECKOUT_SESSION_PARAM];
  if (id === undefined || id.length === 0) return null;
  if (id.includes('{') || id.includes('}')) return null;
  return id;
}

/**
 * Confirms the checkout a paid return names, then refreshes membership.
 * Returns whether the membership was written.
 */
export async function confirmCheckoutReturn(
  deps: ConfirmCheckoutReturnDeps
): Promise<boolean> {
  const sessionId = checkoutSessionId(deps.params);
  if (sessionId === null) return false;
  const confirmed = await deps.confirm(sessionId);
  if (confirmed) deps.refresh();
  return confirmed;
}
