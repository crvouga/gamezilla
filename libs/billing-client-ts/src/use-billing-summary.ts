import { billingSummary } from '@libs/billing-shared-ts/billing-summary-query';
import type { MembershipRow } from '@libs/billing-shared-ts/membership-row';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';
import { membershipRowOf, summaryIsLoading } from './billing-summary-state';

export type MyMembershipRow = {
  readonly row: Accessor<MembershipRow | null>;
  readonly loading: Accessor<boolean>;
};

export function useMyMembershipRow(): MyMembershipRow {
  const summary = createQuery(billingSummary, () => ({}));
  return {
    row: createMemo(() => membershipRowOf(summary())),
    loading: createMemo(() => summaryIsLoading(summary())),
  };
}
