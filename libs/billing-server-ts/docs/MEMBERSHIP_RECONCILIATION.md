# Membership reconciliation

Provider notifications (webhooks, the checkout return page) are hints. The
provider is the source of truth, and every path that learns about a membership
applies it through one entry point, `reconcileMembershipChange`
(`src/reconcile-membership-change.ts`): settle a closed account's payments,
find the owning account (the customer link, or the account the checkout tagged
the subscription with when the link was never written and that account still
exists), then project the provider's current reading with
`applyCurrentMembership` and notify through the sync path.

| Path | When it runs | What it reads |
| --- | --- | --- |
| Callback route | a verified provider notification | the subscription it names |
| Billing screen refresh | the person opens billing with no membership showing | the customer's live membership |
| Checkout return | the person comes back from a paid checkout | the checkout session |
| Membership re-check (`billing-membership-recheck`) | a day after a projected live membership's period ends | that subscription |
| Checkout settlement (`billing-checkout-settlement`) | an hour after a checkout URL is handed out, and again once it can no longer be paid | the customer's live membership |
| Discovery (`billing-membership-discovery`) | every five minutes on the cron outbox drain; a full scan at most every ten minutes per provider | every live membership, page by page |
| Closed-customer payments (same consumer) | every discovery run in which the provider answered; each closed customer at most every six hours, for 400 days after the closure | the customer's payments |

## Reading order

Every projection stores when its reading was taken (`read_at`): each path
stamps the clock just before its provider read, and `applyCurrentMembership`
does the same before each confirming re-read.
`BillingSubscriptionRepository.upsert` refuses a reading taken before the
stored one (an equal time is a reapply and is accepted), so a slow path that
read the provider before another path installed a newer reading never moves
the projection back, even for a moment. Its confirming re-read, stamped later,
still installs anything newer.

## Discovery

`registerMembershipDiscovery` is a recurring outbox consumer: each scheduled
round inserts one event per five-minute slot with a deterministic id, so
overlapping rounds and retries never multiply it. A run claims each provider's
row in `billing_reconciliation_progress` by bumping its `generation`; a run
that loses the claim does nothing. It then lists live memberships, and ended ones still inside the configured
grace period, from the saved cursor (`MembershipBilling.listMemberships`), skips each one the app
already holds identically (or holds for a deleted account), reads the rest
with `readMembership` and reconciles them. Projections, the cursor and the
claim commit in the delivery's transaction, so a crash rolls all of it back
and the next run resumes from the last committed cursor.

A provider failure keeps the cursor, records when the provider became
unreachable (`unavailable_since`) and sets `retry_at` with a backoff of 1, 2,
5 and then 10 minutes; the delivery itself succeeds, so an outage never parks
it.

## Payments after an account closure

A payment can be taken after an account's closure completed on a subscription
that is no longer live (a delayed capture or a retried invoice). Listing live
memberships never sees it, so each discovery run in which the provider
answered also calls `settleClosedCustomerPayments`
(`src/closed-customer-payments.ts`). It takes up to 25 rows of
`billing_account_closures` (pending or complete) confirmed in the last 400
days, least recently checked first, claims each by setting
`payments_checked_at` (a row checked in the last six hours is skipped, so two
runs never check it twice), reads the customer's payments and, when one was
taken at or after the closure and is not fully returned, settles it through
`settleDeletedAccountPayments`. Refunds carry the provider's idempotency
(Stripe's `account-deletion:<payment id>` key, Paddle's pending-adjustment
check), so re-reading never refunds twice. A customer the provider cannot read
counts as checked and comes back after six hours, so it never holds up the
rest.

## Metrics

Each discovery run reports one round through `recordReconciliationRound`
(`src/reconciliation-metrics.ts`, contracts in
`@pkgs/observability-root-shared-ts/billing-metrics`):

| Metric | Source |
| --- | --- |
| `billing.reconciliation.rounds` | `success`, `provider_unavailable` when any provider refused, `failure` when the run threw |
| `billing.reconciliation.backlog` | checkout settlements and re-checks past due and not yet done |
| `billing.reconciliation.oldest.age` | how long the oldest of those has been due |
| `billing.reconciliation.scan.age` | since the stalest provider last completed a full scan (or since discovery first ran for it) |
| `billing.provider.unavailable` | how long the longest-unreachable provider has been failing; 0 while all answer |
| `billing.webhook.timeliness` (`missed`) | each membership discovery found missing or stale and applied |

## Stale entitlement

`billing_subscriptions` is our last reading of the provider. This section
covers what paid access a row grants when the provider can no longer confirm
it. The product rule is
[`specs/billing/unreachable-payment-provider.feature`](../../../specs/billing/unreachable-payment-provider.feature).

### Last confirmation

`billing_subscriptions.confirmed_at` is the last moment a provider reading
was projected onto the row. Every provider reading goes through
`BillingSubscriptionRepository.upsert`, which writes it from the injected
clock. That covers every path in the table above, through `reconcileMembershipChange` and
`applyCurrentMembership`. Discovery skips a membership the app already holds
identically, so it does not refresh `confirmed_at` for that membership. That
is enough: before the period end the period itself covers the membership, and
after a renewal the reading differs and is projected. The re-check a day after
the period end covers a membership whose reading never changes.

A failed or unverifiable reading never writes the row, so it never moves
`confirmed_at`.

### Four states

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

### Durations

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

### Rows stored before `confirmed_at` existed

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
