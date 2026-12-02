import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import type {
  CallbackResult,
  MembershipBilling,
  ReadCallbackInput,
} from '@pkgs/billing-root-shared-ts/membership';
import type { Reconcile } from '@pkgs/notification-adapter-shared-ts/notification-route';
import {
  processExternalEvents,
  recordExternalEvent,
} from '@pkgs/sync-engine-server-ts/external-events';
import { sha256Hex } from '@pkgs/sync-engine-shared-ts/canonical';
import type { BillingEventPayload } from './billing-event-handler';
import {
  BILLING_EVENT_SOURCE_PREFIX,
  billingEventHandler,
} from './billing-event-handler';
import type { VerifiedReconciliation } from './reconcile-verified-change';

export type BillingCallbackHint = {
  readonly provider: MembershipBilling;
  readonly callback: ReadCallbackInput;
  readonly change: Extract<CallbackResult, { kind: 'membership' | 'payments' }>;
  readonly readAtMs: number;
};

export type BillingCallbackReconciliation =
  | VerifiedReconciliation
  | 'too_large'
  | 'accepted';

export type ReconcileBillingCallback = Reconcile<
  BillingCallbackHint,
  BillingCallbackReconciliation
>;

export function reconcileBillingCallback(
  deps: BillingRouteDeps
): ReconcileBillingCallback {
  const handle = billingEventHandler(deps);
  return async (hint) => {
    const source = `${BILLING_EVENT_SOURCE_PREFIX}${hint.provider.provider}`;
    const eventDeps = {
      db: deps.getSqlClient(),
      now: () => deps.clock.now(),
      createId: deps.createId,
    };
    const payload: BillingEventPayload = {
      change: hint.change,
      readAtMs: hint.readAtMs,
    };
    const recorded = await recordExternalEvent(eventDeps, {
      source,
      eventId: sha256Hex(hint.callback.rawBody),
      orderKey: null,
      payload: JSON.stringify(payload),
    });
    if (recorded === 'too_large') return 'too_large';
    await processExternalEvents(eventDeps, source, handle);
    return 'accepted';
  };
}
