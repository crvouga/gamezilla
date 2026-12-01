import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createEffect } from 'solid-js';
import type { BillingView } from './billing-view-model';
import { refreshMembership } from './refresh-membership';
import { useRefreshMembership } from './use-refresh-membership';

export function useProviderMembershipCheck(
  view: Accessor<BillingView>
): () => Promise<boolean> {
  const ask = useRefreshMembership();
  const engine = useSyncEngine();
  const check = (): Promise<boolean> =>
    refreshMembership({ ask, refresh: () => void engine.refreshQueries() });
  createEffect(
    () => view().askProvider,
    (asks) => {
      if (asks) void check();
    }
  );
  return check;
}
