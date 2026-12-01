# Membership reconciliation and stale entitlement

The payment provider is the source of truth for a membership.
`billing_subscriptions` is our last reading of it. Notifications are hints
(`docs/NOTIFICATION_INDEPENDENCE.md`). This document covers what paid access a
row grants when the provider can no longer confirm it. The product rule is
[`specs/billing/unreachable-payment-provider.feature`](../../../specs/billing/unreachable-payment-provider.feature).

## Last confirmation

`billing_subscriptions.confirmed_at` is the last moment a provider reading
was projected onto the row. Every provider reading goes through
`BillingSubscriptionRepository.upsert`, which writes it from the injected
clock:

- the provider callback (`reconcileBillingCallback`);
- the checkout return and the billing-screen refresh
  (`reconcileAccountMembership`, `confirmPaidCheckout`);
- the outbox re-check (`billing-membership-recheck`);
- any discovery scan that projects through `applyMembershipChange`.

A failed or unverifiable reading never writes the row, so it never moves
`confirmed_at`.

## Four states

`membershipConfirmation` in `@pkgs/billing-root-shared-ts/precedence` reads a
row at a moment. Let *verified through* be the later of `confirmed_at` and
the period end. The provider vouched for the membership up to that moment.

| State | When | Paid access |
| --- | --- | --- |
| unknown | no membership row: the provider never confirmed one | none |
| confirmed | not live (`delinquent`, `ended`), or now ≤ verified through + 2 days | as the status says |
| stale | verified through + 2 days < now ≤ verified through + grace | kept |
| unverified | now > verified through + grace | paused |

`membershipGrantsAccess` applies the same bound, and so does the permission
decision. `resolveAccessFacts` in `@libs/permissions-shared-ts` turns an
unverified membership into `membership: 'none'` while `subscription` stays
`live`. A paused member is therefore never offered a second checkout. The row,
its payment evidence and its re-check chain are untouched. The next provider
reading that projects it moves `confirmed_at` to now, and the membership is
confirmed again at once. No person and no support action is involved.

The billing screen shows the stale and unverified states as the `unverified`
notice. That notice says the membership could not be confirmed yet and that
the app keeps trying, and it offers Check again. In these states the screen
also asks the provider itself (`askProvider`), just as it does for a missing
membership.

## Durations

- **Grace (7 days, `billing_grace_period_ms`).** This is the same grace that a
  delinquent or ended membership gets after its period end, and that an
  offline device gets after its last sync. A paying person who cannot be
  confirmed is in the same position as one whose card is being retried: they
  most likely paid, and a week covers any realistic provider outage. During
  that week the re-check runs every day and the outbox retries every hour, so
  a short outage never takes access away. Beyond a week the row is no longer
  evidence of payment. A provider that has given up on a card ends the
  membership within its own retry schedule, which is also about a week. One
  value keeps one rule for business readers: paid access lasts at most 7 days
  past the last thing the provider vouched for.
- **Freshness (2 days, `MEMBERSHIP_CONFIRMATION_FRESH_MS`).** A healthy
  membership is re-read a day after its period end
  (`MEMBERSHIP_RECHECK_AFTER_PERIOD_END_MS`). A second day absorbs outbox
  delay before the screen calls it stale. The renewal notification usually
  confirms it before then anyway.

## Rows stored before `confirmed_at` existed

The column was added without a default or a backfill (no SQL that mints
time). A row whose `confirmed_at` is null is treated as confirmed at the
moment it is read. That is the behavior from before the column existed, so
deploying the column never pauses anyone. The tracking starts lazily:

- Any successful reading writes `confirmed_at`.
- When the re-check gets an unverifiable answer and `confirmed_at` is still
  null, it records now from the injected clock (`trackUnconfirmed`). This
  starts the grace for that row and notifies its owner's devices.

Residual: a legacy row whose every re-check fails outright (the provider is
unreachable rather than returning an unverifiable answer) keeps the earlier
unlimited behavior until the provider answers once.
