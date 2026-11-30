import type { useClientConfig } from '@libs/app-config-client-ts/use-client-config';
import { useSignInState } from '@libs/auth-client-ts/access-facts';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type {
  AccessInputs,
  SubscriptionRow,
} from '@libs/permissions-shared-ts/access-facts';
import {
  accessFactsChangeAtMs,
  governingSubscription,
  resolveAccessFacts,
} from '@libs/permissions-shared-ts/access-facts';
import { createTimedValue } from '@pkgs/clock-client-ts/solid';
import type { Facts } from '@pkgs/permissions-shared-ts/facts';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { createMemo } from 'solid-js';

function sameFacts(a: Facts, b: Facts): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  );
}

/**
 * Local, offline-capable facts for the caller: the local session's sign-in
 * state plus the synced `billing_subscriptions` / `client_config` rows the
 * server replay also reads — never the network — and when the server last
 * confirmed them, so a device offline past grace falls back to free. The
 * facts re-read themselves when grace runs out. The only client code that
 * reads sign-in state or membership, and it is private to this package.
 */
export function useAccessFacts(
  clientConfig: ReturnType<typeof useClientConfig>
) {
  const myId = useMyId();
  const { config } = clientConfig;
  const signedIn = useSignInState();
  const engine = useSyncEngine();
  const confirmedAtMs = createMemo(() => engine.status().lastSyncedAtMs);
  const subscription = createQuery(
    () => sql<SubscriptionRow>`
    SELECT status, current_period_end, cancel_at_period_end
    FROM billing_subscriptions
    WHERE account_id = ${myId()} AND deleted_at IS NULL
    ORDER BY updated_at DESC
    LIMIT 50
  `
  );
  const inputs = createTimedValue(
    (nowMs): AccessInputs => ({
      signedIn: signedIn() === true,
      accountId: signedIn() ? myId() : null,
      subscription: governingSubscription(subscription.rows()),
      nowMs,
      graceMs: config().billing_grace_period_ms,
      confirmedAtMs: confirmedAtMs(),
      billingEnabled: config().billing_enabled,
    }),
    accessFactsChangeAtMs
  );
  const value = createMemo(() => resolveAccessFacts(inputs()), {
    equals: sameFacts,
  });
  return {
    value,
    isLoading: () =>
      signedIn() === null ||
      subscription.isLoading() ||
      clientConfig.isLoading(),
  };
}
