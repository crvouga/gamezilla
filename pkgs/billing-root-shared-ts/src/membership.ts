export type MembershipStatus =
  | 'incomplete'
  | 'trialing'
  | 'active'
  | 'delinquent'
  | 'ended';

export type Membership = {
  readonly periodEndMs: number | null;
  readonly endsAtPeriodEnd: boolean;
  readonly status: MembershipStatus;
};

export type MembershipChange = {
  readonly provider: string;
  readonly customerId: string;
  readonly subscriptionId: string;
  readonly offerPriceKey: string | null;
  readonly membership: Membership;
  readonly creditCents?: number;
};

export type StartCheckoutInput = {
  readonly accountId: string;
  readonly customerId: string | null;
  readonly email: string | null;
  readonly returnUrl: string;
};

export type PaidCheckout = {
  readonly accountId: string | null;
  readonly change: MembershipChange;
};

export type StartCheckoutResult =
  | {
      readonly kind: 'checkout';
      readonly customerId: string;
      readonly url: string;
    }
  | {
      readonly kind: 'live_membership';
      readonly customerId: string;
      readonly change: MembershipChange;
    };

export type OpenPortalInput = {
  readonly accountId: string;
  readonly customerId: string;
  readonly returnUrl: string;
};

export type ReadCallbackInput = {
  readonly headers: Headers;
  readonly rawBody: string;
};

export type MembershipPayment = {
  readonly id: string;
  readonly paidAtMs: number;
  readonly amountMinor: number;
  readonly currency: string;
  readonly refundedMinor: number;
};

export type CallbackResult =
  | { readonly kind: 'unverified' }
  | { readonly kind: 'ignored' }
  | {
      readonly kind: 'payments';
      readonly provider: string;
      readonly customerId: string;
      readonly paidAtMs: number;
    }
  | ({ readonly kind: 'membership' } & MembershipChange);

export type MembershipListing = {
  readonly subscriptionId: string;
  readonly customerId: string;
  readonly accountId: string | null;
  readonly membership: Membership;
};

export type MembershipListRequest = {
  readonly cursor: string | null;
  readonly limit: number;
  readonly endedSinceMs: number | null;
  readonly customerId: string | null;
};

export type MembershipListPage = {
  readonly memberships: readonly MembershipListing[];
  readonly cursor: string | null;
};

export interface MembershipBilling {
  readonly provider: string;
  cancelMembership(subscriptionId: string): Promise<void>;
  readPayments(customerId: string): Promise<readonly MembershipPayment[]>;
  refundPayment(paymentId: string): Promise<void>;
  startCheckout(input: StartCheckoutInput): Promise<StartCheckoutResult>;
  closeCheckouts(customerId: string): Promise<MembershipChange | null>;
  readLiveMembership(customerId: string): Promise<MembershipChange | null>;
  openPortal(input: OpenPortalInput): Promise<{ readonly url: string }>;
  readCallback(input: ReadCallbackInput): Promise<CallbackResult>;
  readMembership(subscriptionId: string): Promise<MembershipChange | null>;
  listMemberships(request: MembershipListRequest): Promise<MembershipListPage>;
  readPaidCheckout(sessionId: string): Promise<PaidCheckout | null>;
}
