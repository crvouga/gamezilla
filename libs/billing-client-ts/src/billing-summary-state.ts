import type { BillingSummaryValue } from '@libs/billing-shared-ts/billing-summary-query';
import { governingRow } from '@libs/billing-shared-ts/governing-row';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';

export function membershipRowOf(
  state: QueryState<BillingSummaryValue>
): MembershipRow | null {
  if (state.availability !== 'available') return null;
  const { membership } = state.value;
  return governingRow(membership === null ? [] : [membership]);
}

export function summaryIsLoading(
  state: QueryState<BillingSummaryValue>
): boolean {
  if (state.availability === 'reading') return true;
  if (state.availability !== 'not_downloaded') return false;
  return state.sync.kind === 'synced' || state.sync.kind === 'refreshing';
}
