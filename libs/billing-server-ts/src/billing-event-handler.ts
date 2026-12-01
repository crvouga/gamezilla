import type { BillingRouteDeps } from '@libs/billing-shared-ts/billing-route-deps';
import { CustomerLinks } from '@libs/billing-shared-ts/customer-links';
import { schedulePaymentAccessCheck } from '@libs/billing-shared-ts/payment-access';
import { recordPaymentEvidence } from '@libs/billing-shared-ts/payment-evidence';
import type {
  CallbackResult,
  MembershipBilling,
} from '@pkgs/billing-root-shared-ts/membership';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import statement from '@pkgs/sql-root-shared-ts/sql';
import type {
  ExternalEvent,
  ExternalEventOutcome,
} from '@pkgs/sync-engine-results-shared-ts/external-event';
import { applyCurrentMembership } from './apply-membership-change';
import { settleDeletedAccountPayments } from './settle-deleted-payments';

export const UNLINKED_CUSTOMER_RETRY_MS = 60_000;

type Handling = BillingRouteDeps & { readonly provider: MembershipBilling };

async function settleIfClosed(
  sql: SqlClient,
  deps: Handling,
  customerId: string
): Promise<boolean> {
  const closures = await sql.query(
    statement<{
      account_id: string;
      confirmed_at: string;
    }>`SELECT account_id, confirmed_at FROM billing_account_closures WHERE provider = ${deps.provider.provider} AND customer_id = ${customerId} LIMIT 1`
  );
  const closure = closures[0];
  if (closure === undefined) return false;
  await sql.transaction((tx) =>
    settleDeletedAccountPayments({
      tx,
      provider: deps.provider,
      customerId,
      accountId: closure.account_id,
      confirmedAtMs: Date.parse(closure.confirmed_at),
      nowMs: deps.clock.now(),
    })
  );
  return true;
}

const DONE: ExternalEventOutcome = { kind: 'done' };

async function recordPayments(
  deps: Handling,
  accountId: string,
  result: Extract<CallbackResult, { kind: 'payments' }>
): Promise<ExternalEventOutcome> {
  const sql = deps.getSqlClient();
  const payments = await deps.provider.readPayments(result.customerId);
  if (await settleIfClosed(sql, deps, result.customerId)) return DONE;
  await sql.transaction(async (tx) => {
    const nowMs = deps.clock.now();
    await recordPaymentEvidence(tx, accountId, deps.provider.provider, {
      payments,
      nowMs,
    });
    await schedulePaymentAccessCheck(tx, {
      provider: deps.provider.provider,
      customerId: result.customerId,
      accountId,
      paidAtMs: result.paidAtMs,
      nowMs,
    });
  });
  return DONE;
}

export async function handleVerifiedCallback(
  deps: Handling,
  result: CallbackResult
): Promise<ExternalEventOutcome> {
  if (result.kind === 'unverified' || result.kind === 'ignored') return DONE;
  if (result.provider !== deps.provider.provider)
    throw new Error(
      `billing callback: ${deps.provider.provider} reported a ${result.provider} change`
    );
  const sql = deps.getSqlClient();
  const accountId = await new CustomerLinks(sql).accountOf(
    result.provider,
    result.customerId
  );
  if (await settleIfClosed(sql, deps, result.customerId)) return DONE;
  if (accountId === null) {
    deps.log.warn('billing callback: no account is linked to the customer', {
      provider: deps.provider.provider,
      kind: result.kind,
    });
    return { kind: 'defer', retryAfterMs: UNLINKED_CUSTOMER_RETRY_MS };
  }
  if (result.kind === 'payments')
    return recordPayments(deps, accountId, result);
  const applied = await applyCurrentMembership({
    sql,
    clock: deps.clock,
    accountId,
    change: result,
    read: () => deps.provider.readMembership(result.subscriptionId),
  });
  if (applied)
    await deps.notifyUser(accountId, 'billing:membership', [
      'billing_subscriptions',
    ]);
  else await settleIfClosed(sql, deps, result.customerId);
  return DONE;
}

export function billingEventHandler(
  deps: BillingRouteDeps
): (event: ExternalEvent) => Promise<ExternalEventOutcome> {
  return async (event) => {
    const provider = deps.billing?.byId.get(
      event.source.slice(event.source.indexOf(':') + 1)
    );
    if (provider === undefined) return DONE;
    return handleVerifiedCallback(
      { ...deps, provider },
      JSON.parse(event.payload) as CallbackResult
    );
  };
}
