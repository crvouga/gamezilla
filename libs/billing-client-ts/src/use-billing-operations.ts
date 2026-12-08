import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import {
  confirmCheckoutReturn,
  openBillingPortal,
  refreshMembership,
  startCheckout,
} from '@libs/billing-shared-ts/billing-operations';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useOpenExternalUrl } from '@pkgs/ui-root-client-ts/external-url';
import { createBoundedCache } from '@pkgs/ui-root-shared-ts/bounded-cache';
import type { BillingOperationDeps } from './run-billing-operation';
import { runConfirmation, runProviderHandoff } from './run-billing-operation';

const HANDOFFS = createBoundedCache<string, true>(64);

function useBillingOperationDeps(): BillingOperationDeps {
  const client = useMutationClient();
  const engine = useSyncEngine();
  const timers = useTimers();
  return {
    mutate: (m, args) => client.mutate(m, args),
    openOperation: (def, selection) => engine.openOperation(def, selection),
    timers,
    handoffs: HANDOFFS,
  };
}

export function useSubscribe(): (args: {
  readonly returnUrl: string;
}) => Promise<string> {
  const deps = useBillingOperationDeps();
  return (args) => runProviderHandoff(deps, startCheckout, args);
}

export function useManageSubscription(): (
  allowDeparture: () => void
) => Promise<void> {
  const env = useOptionalClientEnv();
  const deps = useBillingOperationDeps();
  const openExternalUrl = useOpenExternalUrl();
  return async (allowDeparture) => {
    const origin = env?.origin() ?? '';
    const url = await runProviderHandoff(deps, openBillingPortal, {
      returnUrl: `${origin}${PLUS_MEMBERSHIP_OFFER.portal.defaultReturnUrlPath}`,
    });
    allowDeparture();
    await openExternalUrl(url);
  };
}

export function useConfirmCheckout(): (
  sessionId: string,
  provider?: string
) => Promise<boolean> {
  const deps = useBillingOperationDeps();
  return (sessionId, provider) =>
    runConfirmation(deps, confirmCheckoutReturn, {
      sessionId,
      ...(provider !== undefined ? { provider } : {}),
    });
}

export function useRefreshMembership(): () => Promise<boolean> {
  const deps = useBillingOperationDeps();
  return () => runConfirmation(deps, refreshMembership, {});
}
