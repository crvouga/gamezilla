import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { governingRow } from '@libs/billing-shared-ts/governing-row';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';

export type MyMembershipRow = {
  readonly row: Accessor<MembershipRow | null>;
  readonly loading: Accessor<boolean>;
};

export function useMyMembershipRow(): MyMembershipRow {
  const myId = useMyId();
  const engine = useSyncEngine();
  const query = createQuery(
    () => sql<MembershipRow>`
    SELECT status, price_key, current_period_end, cancel_at_period_end,
      credit_cents, confirmed_at
    FROM billing_subscriptions
    WHERE account_id = ${myId()} AND deleted_at IS NULL
    ORDER BY updated_at DESC
    LIMIT 50
  `
  );
  const row = createMemo(() => governingRow(query.rows()));
  const loading = createMemo(() => {
    if (query.isLoading()) return true;
    if (row() !== null) return false;
    const status = engine.status();
    return status.online && !status.hasEverSynced && status.lastError === null;
  });
  return { row, loading };
}
