import { describeAuthoritativeSourceContract } from '@pkgs/notification-adapter-shared-ts/authoritative-source-contract';
import type { ContractSituation } from './contract-fixtures';
import { checkoutInput } from './contract-fixtures';
import type { MembershipBilling } from './membership';
import { membershipSource } from './membership-source';
import { createMembershipProviders } from './providers';

export type MembershipSourceContractHarness = {
  readonly billing: MembershipBilling;
  setSubscription(subscription: {
    readonly id: string;
    readonly customerId: string;
    readonly priceKey: string | null;
    readonly situation: ContractSituation;
  }): void;
  setUnavailable(unavailable: boolean): void;
};

async function openSource(
  open: () => Promise<MembershipSourceContractHarness>
) {
  const harness = await open();
  const { billing } = harness;
  const customer = async () =>
    (await billing.startCheckout(checkoutInput('acct-1', null))).customerId;
  return {
    source: membershipSource(
      createMembershipProviders({ all: [billing], checkout: billing.provider })
    ),
    present: async () => {
      const customerId = await customer();
      harness.setSubscription({
        id: 'sub_authoritative',
        customerId,
        priceKey: 'subscription_monthly',
        situation: 'active',
      });
      return { provider: billing.provider, customerId };
    },
    absent: async () => ({
      provider: billing.provider,
      customerId: await customer(),
    }),
    setUnavailable: (unavailable: boolean) =>
      harness.setUnavailable(unavailable),
  };
}

export function describeMembershipSourceContract(
  open: () => Promise<MembershipSourceContractHarness>
): void {
  describeAuthoritativeSourceContract(() => openSource(open), {
    discovers: false,
  });
}
