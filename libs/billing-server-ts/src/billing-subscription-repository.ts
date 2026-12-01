import { subscriptionProjectedEvent } from '@libs/billing-shared-ts/telemetry';
import { telemetrySubjectId } from '@libs/observability-shared-ts/domain-event';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type MembershipProjection = {
  readonly provider: string;
  readonly accountId: string;
  readonly subscriptionId: string;
  readonly offerPriceKey: string | null;
  readonly status: string;
  readonly periodEndMs: number | null;
  readonly endsAtPeriodEnd: boolean;
  readonly creditCents: number | null;
  readonly readAtMs: number;
};

export class BillingSubscriptionRepository {
  constructor(
    private readonly tx: SqlTx,
    private readonly clock: Clock
  ) {}

  async upsert(projection: MembershipProjection): Promise<boolean> {
    const nowIso = new Date(this.clock.now()).toISOString();
    const periodEnd =
      projection.periodEndMs === null
        ? null
        : new Date(projection.periodEndMs).toISOString();
    const canceledAt = projection.endsAtPeriodEnd
      ? sql`COALESCE(billing_subscriptions.canceled_at, EXCLUDED.canceled_at)`
      : projection.status === 'ended'
        ? sql`billing_subscriptions.canceled_at`
        : sql`NULL`;
    const result = await this.tx.run(sql<void>`
      INSERT INTO billing_subscriptions (
        id, created_at, updated_at, deleted_at,
        account_id, provider, provider_subscription_id, price_key,
        status, current_period_end, cancel_at_period_end, credit_cents, canceled_at,
        confirmed_at,
        read_at
      )
      SELECT
        ${`${projection.provider}:${projection.subscriptionId}`},
        ${nowIso}, ${nowIso}, ${null},
        ${projection.accountId},
        ${projection.provider},
        ${projection.subscriptionId},
        ${projection.offerPriceKey},
        ${projection.status},
        ${periodEnd},
        ${projection.endsAtPeriodEnd ? 1 : 0},
        ${projection.creditCents},
        ${projection.endsAtPeriodEnd ? nowIso : null},
        ${nowIso},
        ${new Date(projection.readAtMs).toISOString()}
      WHERE NOT EXISTS (
        SELECT 1 FROM billing_account_closures
        WHERE account_id = ${projection.accountId}
      )
      ON CONFLICT (id) DO UPDATE SET
        updated_at = EXCLUDED.updated_at,
        account_id = EXCLUDED.account_id,
        provider = EXCLUDED.provider,
        price_key = EXCLUDED.price_key,
        status = EXCLUDED.status,
        current_period_end = EXCLUDED.current_period_end,
        cancel_at_period_end = EXCLUDED.cancel_at_period_end,
        canceled_at = ${canceledAt},
        credit_cents = COALESCE(EXCLUDED.credit_cents, billing_subscriptions.credit_cents),
        confirmed_at = EXCLUDED.confirmed_at,
        read_at = EXCLUDED.read_at
      WHERE billing_subscriptions.deleted_at IS NULL
        AND (billing_subscriptions.read_at IS NULL OR billing_subscriptions.read_at <= EXCLUDED.read_at)
    `);
    if (result.changes > 0)
      await subscriptionProjectedEvent.outbox.enqueue(
        {
          tx: this.tx,
          env: {
            now: () => new Date(nowIso),
            createId: () => projection.subscriptionId,
          },
        },
        {
          envelope: {
            id: telemetrySubjectId(
              JSON.stringify([
                projection.provider,
                projection.accountId,
                projection.subscriptionId,
                projection.offerPriceKey,
                projection.status,
                projection.periodEndMs,
                projection.endsAtPeriodEnd,
                projection.creditCents,
              ])
            ),
            occurredAtMs: Date.parse(nowIso),
          },
          attributes: {
            'subscription.id': telemetrySubjectId(
              `${projection.provider}:${projection.subscriptionId}`
            ),
            'subscription.status': projection.status,
            'subscription.cancel_at_period_end': projection.endsAtPeriodEnd,
          },
        }
      );
    return result.changes > 0;
  }

  async trackUnconfirmed(target: {
    readonly provider: string;
    readonly subscriptionId: string;
  }): Promise<readonly string[]> {
    const nowIso = new Date(this.clock.now()).toISOString();
    const rows = await this.tx.query<{ readonly account_id: string }>(sql<{
      readonly account_id: string;
    }>`
      UPDATE billing_subscriptions
      SET confirmed_at = ${nowIso}, updated_at = ${nowIso}
      WHERE provider = ${target.provider}
        AND provider_subscription_id = ${target.subscriptionId}
        AND confirmed_at IS NULL
        AND deleted_at IS NULL
      RETURNING account_id
    `);
    return rows.map((row) => row.account_id);
  }
}
