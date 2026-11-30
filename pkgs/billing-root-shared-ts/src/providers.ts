import type { MembershipBilling } from './membership';
import type { PlusMembershipOffer } from './offer';

export type MembershipProviders = {
  readonly checkout: MembershipBilling;
  readonly byId: ReadonlyMap<string, MembershipBilling>;
};

const PROVIDER_ID = /^[a-z][a-z0-9-]{0,31}$/;

export function isMembershipProviderId(value: string): boolean {
  return PROVIDER_ID.test(value);
}

export function createMembershipProviders(args: {
  readonly all: readonly MembershipBilling[];
  readonly checkout: string;
}): MembershipProviders {
  const byId = new Map<string, MembershipBilling>();
  for (const billing of args.all) {
    if (!isMembershipProviderId(billing.provider)) {
      throw new Error(
        `billing: provider id '${billing.provider}' must be a lowercase slug`
      );
    }
    if (byId.has(billing.provider)) {
      throw new Error(
        `billing: two adapters claim provider id '${billing.provider}'`
      );
    }
    byId.set(billing.provider, billing);
  }
  const checkout = byId.get(args.checkout);
  if (checkout === undefined) {
    const known = [...byId.keys()].join(', ') || '(none)';
    throw new Error(
      `billing: checkout provider '${args.checkout}' is not configured (configured: ${known})`
    );
  }
  return { checkout, byId };
}

export function membershipCallbackPath(
  offer: PlusMembershipOffer,
  provider: string
): string {
  if (!isMembershipProviderId(provider)) {
    throw new Error(
      `billing: provider id '${provider}' must be a lowercase slug`
    );
  }
  return `${offer.callbackPath}/${provider}`;
}
