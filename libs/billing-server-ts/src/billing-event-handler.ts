import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import type { CallbackResult } from '@pkgs/billing-root-shared-ts/membership';
import type {
  ExternalEvent,
  ExternalEventOutcome,
} from '@pkgs/sync-engine-results-shared-ts/external-event';
import { z } from 'zod';
import { membershipChangeShape } from './membership-change-schema';
import { reconcileVerifiedChange } from './reconcile-verified-change';

export const BILLING_EVENT_SOURCE_PREFIX = 'billing:';

export const UNLINKED_CUSTOMER_RETRY_MS = 60_000;

const DONE: ExternalEventOutcome = { kind: 'done' };

export type BillingEventPayload = {
  readonly change: CallbackResult;
  readonly readAtMs: number;
};

const billingEventPayloadSchema: z.ZodType<BillingEventPayload> = z.object({
  change: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('unverified') }),
    z.object({ kind: z.literal('ignored') }),
    z.object({
      kind: z.literal('payments'),
      provider: z.string(),
      customerId: z.string(),
      paidAtMs: z.number(),
    }),
    membershipChangeShape.extend({ kind: z.literal('membership') }),
  ]),
  readAtMs: z.number(),
});

export function billingEventHandler(
  deps: BillingRouteDeps
): (event: ExternalEvent) => Promise<ExternalEventOutcome> {
  const log = deps.log.child({ route: 'billing:callback' });
  return async (event) => {
    const provider = deps.billing?.byId.get(
      event.source.slice(event.source.indexOf(':') + 1)
    );
    if (provider === undefined) return DONE;
    const { change, readAtMs } = billingEventPayloadSchema.parse(
      JSON.parse(event.payload)
    );
    if (change.kind === 'unverified' || change.kind === 'ignored') return DONE;
    const outcome = await reconcileVerifiedChange(deps, log, {
      provider,
      change,
      readAtMs,
      readMembership:
        change.kind === 'membership'
          ? () => provider.readMembership(change.subscriptionId)
          : async () => null,
    });
    return outcome === 'unlinked'
      ? { kind: 'defer', retryAfterMs: UNLINKED_CUSTOMER_RETRY_MS }
      : DONE;
  };
}
