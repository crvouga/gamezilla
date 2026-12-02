import type { BillingSummaryValue } from '@libs/billing-shared-ts/billing-summary-query';
import { governingRow } from '@libs/billing-shared-ts/governing-row';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import type { QueryState } from '@pkgs/sync-engine-snapshots-client-ts/query-state';

export function membershipRowOf(
  state: QueryState<BillingSummaryValue>
): MembershipRow | null {
  switch (state.availability) {
    case 'available': {
      const { membership } = state.value;
      return governingRow(membership === null ? [] : [membership]);
    }
    case 'reading':
    case 'not_downloaded':
    case 'denied':
      return null;
  }
}

export function summaryIsLoading(
  state: QueryState<BillingSummaryValue>
): boolean {
  switch (state.availability) {
    case 'reading':
      return true;
    case 'not_downloaded':
      return state.sync.kind === 'synced' || state.sync.kind === 'refreshing';
    case 'available':
    case 'denied':
      return false;
  }
}
