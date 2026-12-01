import type { MembershipChange } from '@pkgs/billing-root-shared-ts/membership';
import type { WebhookTimeliness } from '@pkgs/observability-root-shared-ts/billing-metrics';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import statement from '@pkgs/sql-root-shared-ts/sql';

type Projection = {
  readonly price_key: string | null;
  readonly status: string;
  readonly current_period_end: string | Date | null;
  readonly cancel_at_period_end: number | boolean;
};

function periodEndOf(value: Projection['current_period_end']): number | null {
  return value === null ? null : new Date(value).getTime();
}

export async function webhookTimeliness(
  sql: SqlClient,
  change: MembershipChange
): Promise<WebhookTimeliness> {
  const [local] = await sql.query(
    statement<Projection>`SELECT price_key, status, current_period_end, cancel_at_period_end FROM billing_subscriptions WHERE id = ${`${change.provider}:${change.subscriptionId}`} AND deleted_at IS NULL LIMIT 1`
  );
  const alreadyShown =
    local !== undefined &&
    local.price_key === change.offerPriceKey &&
    local.status === change.membership.status &&
    periodEndOf(local.current_period_end) === change.membership.periodEndMs &&
    Boolean(local.cancel_at_period_end) === change.membership.endsAtPeriodEnd;
  return alreadyShown ? 'late' : 'first';
}
