import { BILLING_OPERATION_REJECTIONS } from '@libs/billing-shared-ts/billing-operations';

export type BillingRequestFailure =
  | 'has_membership'
  | 'provider_unavailable'
  | 'expired'
  | 'failed';

export class BillingRequestError extends Error {
  constructor(
    readonly failure: BillingRequestFailure,
    message: string
  ) {
    super(message);
    this.name = 'BillingRequestError';
  }
}

export function billingFailureOfRejection(code: string): BillingRequestFailure {
  if (code === BILLING_OPERATION_REJECTIONS.hasMembership)
    return 'has_membership';
  if (
    code === BILLING_OPERATION_REJECTIONS.membershipPending ||
    code === BILLING_OPERATION_REJECTIONS.providerUnavailable ||
    code === BILLING_OPERATION_REJECTIONS.providerNoUrl
  )
    return 'provider_unavailable';
  return 'failed';
}

export function billingFailureIn(error: unknown): BillingRequestFailure | null {
  return error instanceof BillingRequestError ? error.failure : null;
}
