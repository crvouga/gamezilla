import type {
  MembershipBilling,
  MembershipChange,
  PaidCheckout,
} from './membership';
import type { MembershipProviders } from './providers';

export type ProviderDiscoveryPage<Key> = {
  readonly keys: readonly Key[];
  readonly next: string | null;
};

export type ProviderRead<Key, Fact> = {
  readonly authority: string;
  readonly readAuthoritative: (key: Key) => Promise<Fact | null>;
  readonly discover?: (
    cursor: string | null
  ) => Promise<ProviderDiscoveryPage<Key>>;
};

export const MEMBERSHIP_DISCOVERY_SOURCE_PAGE = 100;

type MembershipCursor = {
  readonly provider: string;
  readonly cursor: string | null;
};

function isMembershipCursor(value: unknown): value is MembershipCursor {
  return (
    typeof value === 'object' &&
    value !== null &&
    'provider' in value &&
    typeof value.provider === 'string' &&
    'cursor' in value &&
    (typeof value.cursor === 'string' || value.cursor === null)
  );
}

function readMembershipCursor(
  providers: readonly string[],
  cursor: string | null
): MembershipCursor | null {
  if (cursor === null) {
    const first = providers[0];
    return first === undefined ? null : { provider: first, cursor: null };
  }
  const parsed: unknown = JSON.parse(cursor);
  if (!isMembershipCursor(parsed)) {
    throw new Error('billing: discovery cursor is malformed');
  }
  if (!providers.includes(parsed.provider)) {
    throw new Error(`billing: discovery cursor names '${parsed.provider}'`);
  }
  return parsed;
}

async function discoverMemberships(
  providers: MembershipProviders | null,
  cursor: string | null
): Promise<ProviderDiscoveryPage<MembershipKey>> {
  const ids = [...(providers?.byId.keys() ?? [])];
  const at = readMembershipCursor(ids, cursor);
  if (at === null) return { keys: [], next: null };
  const page = await configured(providers, at.provider).listMemberships({
    cursor: at.cursor,
    limit: MEMBERSHIP_DISCOVERY_SOURCE_PAGE,
    endedSinceMs: null,
    customerId: null,
  });
  const following = ids[ids.indexOf(at.provider) + 1];
  const next: MembershipCursor | null =
    page.cursor !== null
      ? { provider: at.provider, cursor: page.cursor }
      : following === undefined
        ? null
        : { provider: following, cursor: null };
  return {
    keys: page.memberships.map((listing) => ({
      provider: at.provider,
      customerId: listing.customerId,
    })),
    next: next === null ? null : JSON.stringify(next),
  };
}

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
): ProviderRead<MembershipKey, MembershipChange> {
  return {
    authority: 'the billing provider’s live membership',
    readAuthoritative: async (key) =>
      await configured(providers, key.provider).readLiveMembership(
        key.customerId
      ),
    discover: (cursor) => discoverMemberships(providers, cursor),
  };
}

export function paidCheckoutSource(
  providers: MembershipProviders | null
): ProviderRead<string, PaidCheckout> {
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
