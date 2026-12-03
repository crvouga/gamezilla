export const BILLING_LIVE_READ_MAX_AGE_MS = 30_000;
export const BILLING_LIVE_READ_MAX_STALE_MS = 24 * 60 * 60_000;

export function billingLiveReadKey(
  provider: string,
  accountId: string
): string {
  return `billing:live:${provider}:${accountId}`;
}
