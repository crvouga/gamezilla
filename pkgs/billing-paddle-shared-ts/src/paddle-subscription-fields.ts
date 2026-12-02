import type { Membership } from '@pkgs/billing-root-shared-ts/membership';
import { membershipStatusOf } from './membership-status';
import type { PaddleSubscription } from './wire';

function readTimeMs(value: string | null | undefined): number | null {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function accessEndMs(
  subscription: PaddleSubscription,
  ended: boolean
): number | null {
  const periodEndMs = readTimeMs(subscription.current_billing_period?.ends_at);
  if (!ended) return periodEndMs;
  const stoppedMs =
    readTimeMs(subscription.canceled_at) ?? readTimeMs(subscription.paused_at);
  if (stoppedMs === null) return periodEndMs;
  return periodEndMs === null ? stoppedMs : Math.min(periodEndMs, stoppedMs);
}

export function toMembership(
  subscription: PaddleSubscription,
  forcedEnded: boolean
): Membership {
  const status = forcedEnded
    ? 'ended'
    : membershipStatusOf(subscription.status);
  const scheduled = subscription.scheduled_change?.action;
  return {
    status,
    periodEndMs: accessEndMs(subscription, status === 'ended'),
    endsAtPeriodEnd:
      status !== 'ended' && (scheduled === 'cancel' || scheduled === 'pause'),
  };
}
