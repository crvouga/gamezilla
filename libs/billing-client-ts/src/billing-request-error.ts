import { jsonField } from './json-field';

export type BillingRequestFailure =
  | 'has_membership'
  | 'provider_unavailable'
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

export function billingFailureOf(status: number): BillingRequestFailure {
  if (status === 409) return 'has_membership';
  if (status >= 500 && status <= 599) return 'provider_unavailable';
  return 'failed';
}

export function billingFailureIn(error: unknown): BillingRequestFailure | null {
  return error instanceof BillingRequestError ? error.failure : null;
}

export async function providerUrlFrom(
  res: Response,
  what: 'checkout' | 'portal'
): Promise<string> {
  if (!res.ok) {
    throw new BillingRequestError(
      billingFailureOf(res.status),
      `billing ${what} failed (${String(res.status)})`
    );
  }
  const body: unknown = await res.json();
  const url = jsonField(body, 'url');
  if (typeof url !== 'string' || url.length === 0) {
    throw new BillingRequestError('failed', `billing ${what} returned no url`);
  }
  return url;
}
