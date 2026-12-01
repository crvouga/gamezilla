import type { AuthoritativeSource } from '@pkgs/notification-adapter-shared-ts/authoritative-source';
import type {
  MembershipBilling,
  MembershipChange,
  PaidCheckout,
} from './membership';
import type { MembershipProviders } from './providers';

export type MembershipKey = {
  readonly provider: string;
  readonly customerId: string;
};

function configured(
  providers: MembershipProviders | null,
  provider: string
): MembershipBilling {
  const billing = providers?.byId.get(provider);
  if (billing === undefined) {
    throw new Error(`billing: provider '${provider}' is not configured`);
  }
  return billing;
}

export function membershipSource(
  providers: MembershipProviders | null
): AuthoritativeSource<MembershipKey, MembershipChange> {
  return {
    authority: 'the billing provider’s live membership',
    readAuthoritative: async (key) =>
      await configured(providers, key.provider).readLiveMembership(
        key.customerId
      ),
  };
}

export function paidCheckoutSource(
  providers: MembershipProviders | null
): AuthoritativeSource<string, PaidCheckout> {
  return {
    authority: 'the checkout provider’s paid checkout session',
    readAuthoritative: async (sessionId) => {
      if (providers === null) {
        throw new Error('billing: no checkout provider is configured');
      }
      return await providers.checkout.readPaidCheckout(sessionId);
    },
  };
}
