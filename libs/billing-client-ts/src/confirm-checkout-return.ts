import { CHECKOUT_SESSION_PARAM } from '@pkgs/billing-root-shared-ts/checkout-return';

export type ConfirmCheckoutReturnDeps = {
  readonly params: Readonly<Record<string, string | undefined>>;
  readonly confirm: (sessionId: string) => Promise<boolean>;
  readonly refresh: () => void;
};

export function checkoutSessionId(
  params: Readonly<Record<string, string | undefined>>
): string | null {
  const id = params[CHECKOUT_SESSION_PARAM];
  if (id === undefined || id.length === 0) return null;
  if (id.includes('{') || id.includes('}')) return null;
  return id;
}

export async function confirmCheckoutReturn(
  deps: ConfirmCheckoutReturnDeps
): Promise<boolean> {
  const sessionId = checkoutSessionId(deps.params);
  if (sessionId === null) return false;
  const confirmed = await deps.confirm(sessionId);
  if (confirmed) deps.refresh();
  return confirmed;
}
