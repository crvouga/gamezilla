import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';

const HOUR_MS = 60 * 60 * 1000;

export const CHECKOUT_SETTLEMENT_GRACE_MS = HOUR_MS;

export const CHECKOUT_OPEN_MS = 25 * HOUR_MS;

export type PendingCheckout = {
  readonly provider: string;
  readonly accountId: string;
  readonly customerId: string;
  readonly startedAtMs: number;
};

export const checkoutSettlementDue = createMessageNamespace(
  'billing',
  'membership'
)(
  'checkout-settlement-due',
  (value): value is PendingCheckout =>
    isPlainRecord(value) &&
    typeof value['provider'] === 'string' &&
    typeof value['accountId'] === 'string' &&
    typeof value['customerId'] === 'string' &&
    typeof value['startedAtMs'] === 'number'
);

export function pendingCheckoutId(
  checkout: Pick<PendingCheckout, 'provider' | 'customerId' | 'startedAtMs'>,
  stage: 'grace' | 'final'
): string {
  const window = Math.floor(
    checkout.startedAtMs / CHECKOUT_SETTLEMENT_GRACE_MS
  );
  return `billing-checkout:${checkout.provider}:${checkout.customerId}:${String(window)}:${stage}`;
}

export async function recordPendingCheckout(
  tx: SqlTx,
  checkout: PendingCheckout,
  at: { readonly stage: 'grace' | 'final'; readonly nowMs: number }
): Promise<void> {
  const { stage } = at;
  const id = pendingCheckoutId(checkout, stage);
  const dueAtMs =
    checkout.startedAtMs +
    (stage === 'grace' ? CHECKOUT_SETTLEMENT_GRACE_MS : CHECKOUT_OPEN_MS);
  await new Outbox({
    tx,
    env: { now: () => new Date(at.nowMs), createId: () => id },
  }).send({
    id,
    message: checkoutSettlementDue(checkout),
    availableAt: new Date(dueAtMs),
  });
}
