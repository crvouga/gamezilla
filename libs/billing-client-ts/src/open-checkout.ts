import { billingFailureIn } from './billing-request-error';

export type OpenCheckoutDeps = {
  readonly setAwaiting: (awaiting: boolean) => void;
  readonly start: () => Promise<string>;
  readonly open: (url: string) => Promise<void>;
  readonly refresh: () => void;
};

export async function openCheckout(deps: OpenCheckoutDeps): Promise<void> {
  deps.setAwaiting(true);
  try {
    await deps.open(await deps.start());
  } catch (error) {
    deps.setAwaiting(false);
    if (billingFailureIn(error) === 'has_membership') deps.refresh();
    throw error;
  }
}
