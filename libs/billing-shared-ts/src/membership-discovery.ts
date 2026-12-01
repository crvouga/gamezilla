import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import { isOutboxRecurringSlot } from '@pkgs/outbox-shared-ts/recurring';

const MINUTE_MS = 60_000;

export const MEMBERSHIP_DISCOVERY_EVERY_MS = 5 * MINUTE_MS;

export const MEMBERSHIP_FULL_SCAN_INTERVAL_MS = 10 * MINUTE_MS;

export const MEMBERSHIP_DISCOVERY_PAGE_SIZE = 100;

export const MEMBERSHIP_DISCOVERY_PAGES_PER_RUN = 10;

export const CLOSED_CUSTOMERS_CHECKED_PER_RUN = 25;

export const MEMBERSHIP_DISCOVERY_BACKOFF_MS: readonly number[] = [
  MINUTE_MS,
  2 * MINUTE_MS,
  5 * MINUTE_MS,
  10 * MINUTE_MS,
];

export function membershipDiscoveryBackoffMs(failures: number): number {
  const steps = MEMBERSHIP_DISCOVERY_BACKOFF_MS;
  return steps[Math.min(Math.max(failures, 1), steps.length) - 1] ?? MINUTE_MS;
}

export const membershipDiscoveryDue = createMessageNamespace(
  'billing',
  'membership'
)('discovery-due', isOutboxRecurringSlot);
