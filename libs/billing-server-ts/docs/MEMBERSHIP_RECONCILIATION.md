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
| Discovery (`billing-membership-discovery`) | every five minutes on the cron outbox drain; a full scan at most hourly per provider | every live membership, page by page |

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

A provider failure keeps the cursor, counts
`billing.reconciliation.provider.unavailable`, and sets `retry_at` with a
backoff of 1, 5, 15 and then 60 minutes; the delivery itself succeeds, so an
outage never parks it.

## Metrics

Names live in `src/reconciliation-metrics.ts`; the discovery run reports the
gauges every five minutes.

| Metric | Type | Meaning |
| --- | --- | --- |
| `billing.reconciliation.backlog` | gauge | Checkout settlements and re-checks past due and not yet done |
| `billing.reconciliation.oldest.age` | gauge (s) | How long the oldest of those has been due |
| `billing.reconciliation.scan.age` | gauge (s) | Since the stalest provider's last completed full scan started (or since discovery first ran for it) |
| `billing.reconciliation.provider.unavailable` | counter | Reconciliation reads a provider failed |
| `billing.reconciliation.discovered` | counter | Memberships discovery found missing or stale |
