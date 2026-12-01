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

## Discovery

`registerMembershipDiscovery` is a recurring outbox consumer: each scheduled
round inserts one event per five-minute slot with a deterministic id, so
overlapping rounds and retries never multiply it. A run claims each provider's
row in `billing_reconciliation_progress` by bumping its `generation`; a run
that loses the claim does nothing. It then lists live memberships from the
saved cursor (`MembershipBilling.listLiveMemberships`), skips each one the app
already holds identically (or holds for a deleted account), reads the rest
with `readMembership` and reconciles them. Projections, the cursor and the
claim commit in the delivery's transaction, so a crash rolls all of it back
and the next run resumes from the last committed cursor.

A provider failure keeps the cursor, records when the provider became
unreachable (`unavailable_since`) and sets `retry_at` with a backoff of 1, 2,
5 and then 10 minutes; the delivery itself succeeds, so an outage never parks
it.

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
