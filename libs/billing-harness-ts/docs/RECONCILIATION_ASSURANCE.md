# Membership reconciliation assurance

What is established about keeping a person's membership projection
(`billing_subscriptions`) equal to the payment provider's authoritative state
**without relying on any notification**, how strongly, and what is not.

Principle: a webhook or any other notification is a hint. Only a read of the
provider installs state, and reconciliation from authoritative state alone
must converge.

The model is [`formal/tla/reconciliation.tla`](../formal/tla/reconciliation.tla);
[`formal/tla/manifest.json`](../formal/tla/manifest.json) lists every
configuration, its bounds, the properties it checks and the outcome it must
have. TLC runs from the pinned Apalache distribution (`mise.toml`;
`src/reconciliation-tlc.ts`).

Three strength classes are used and never mixed:

| Class | Meaning here |
| --- | --- |
| **PROVEN** | TLC exhausted every behaviour of the TLA+ model within the stated bounds. Bounded model checking: not a proof for unbounded systems, and about the model, not the TypeScript. |
| **TESTED** | The production functions were run under traces exported from TLC and never violated the stated relation. Evidence, not proof. |
| **NOT COVERED** | No evidence. Listed so nobody reads a claim into silence. |

## The model

| Model element | Meaning | Production counterpart |
| --- | --- | --- |
| `hist`, `aver` | The provider's authoritative membership per account as a versioned history: `none`, `active` for a period, `ended`. Changes: subscribe, cancel, renew or lapse at period end. | Stripe or Paddle subscription |
| `clock` | Which billing period the wall clock is in; advances only at a period end. | `Clock` |
| `up` | Provider availability; outages spend the fault budget and always end (fairness on `Recover`). | provider HTTP errors |
| `inbox` | Notifications: a set, so delivery may be delayed, reordered, duplicated (a fault) or dropped (free, any number). With `Notifications = FALSE` none are ever sent. | webhooks (`billing-callback-route.ts`) |
| `local` | The durable projection; its `ver` is a ghost naming the provider version it was copied from. | `billing_subscriptions` row; `read_at` (when its reading was taken) stands for `ver` |
| `job` | Durable obligation per account: pending, re-dirtied by a new obligation, and the lease holder. | an `outbox_deliveries` row (the re-check per subscription, checkout settlement, the discovery round), claimed oldest first under a 5-minute lease (`pkgs/outbox-shared-ts/src/delivery-claim.ts`) and committed in the delivery's transaction after re-locking that lease (`drain.ts`) |
| `rec` | Volatile reconciler memory: claimed account and the reading. A crash wipes it at any step boundary; the lease survives and expires. | `reconcileAccountMembership`, recheck consumer |
| `cursor`, `covered` | Durable discovery cursor over the provider's listing, restarted after every pass; `covered` is a ghost of the accounts enqueued in this pass. | `billing_reconciliation_progress` (cursor and claim generation), committed with each page's projections (`libs/billing-server-ts/src/membership-discovery-consumer.ts`), plus checkout settlement as the pending-checkout fallback |
| `client` | An offline client's copy of the projection, refreshed only when it reconnects (weak fairness). | synced `billing_subscriptions` on a device |
| `intent`, `keyUsed`, `effects` | A durable cancel command sent under an idempotency key; the response may be lost after the provider applied it. | `cancelMembership` |

Obligations come from four sources, each of which writes the durable `job`
record: a delivered notification, a discovery page, the recheck after a period
end, and a cancel request. Only `Apply` (a fenced write of a reading the holder
took from the provider) changes `local`.

A projection **grants** when it is `active` in the current period. It is
**stale** when it is `active` for a period that has ended: stale neither grants
nor revokes, and only a later read changes it.

## Properties

| Property | Kind | Statement |
| --- | --- | --- |
| `LocalIsNewestRead` | invariant | The projection is exactly the provider state at the newest committed read. |
| `NoUnsupportedGrant` | invariant | The projection grants only if the provider's state at the last successful (committed) read supports it in the current period. |
| `ReadsNeverAhead` | invariant | No projection names a provider version that does not yet exist. |
| `StaleNeitherGrantsNorRevokes` | invariant | Stale is distinct: it does not grant and it is not a revocation. |
| `ClientIsSupported` | invariant | An offline client holds an earlier committed read and grants only what that read supported. |
| `Recoverability` | invariant | Every accepted, unfinished obligation is durable (pending) or still held by a live handler. |
| `ScanNeverSkips` | invariant | Every account the discovery cursor has passed in this pass was enqueued. |
| `CrashConsistent` | invariant | A finished, unheld job implies the projection is at least as new as the provider state when the obligation was accepted. |
| `ExternalAtMostOnce` | invariant | A provider command takes effect at most once despite lost responses and retries. |
| `OnlyReadsInstall` | action | The projection changes only by applying a provider read; a notification alone never installs state. |
| `VersionMonotone` | action | The projection never moves to an older provider version. |
| `ReapplyIsNoop` | action | Idempotency: applying a reading the projection already holds changes nothing. |
| `AuthorityOnly` | refinement | Every behaviour refines a machine with no notifications at all, in which the projection only advances to a provider state that existed. |
| `ConvergesEventually` | liveness | Each projection eventually equals the provider's state and stays equal. |
| `StaleResolves` | liveness | Every stale projection is eventually re-verified. |
| `ClientConverges` | liveness | A client that reconnects eventually holds the authoritative state. |
| `CommandsSettle` | liveness | Every requested cancel is eventually confirmed. |

Notifications on and off: `liveness-notifications-off` checks convergence
with no notification ever sent, as its own configuration. Both it and
`liveness-notifications-on` check `AuthorityOnly`, so the outcome with
notifications is a behaviour of the same notification-free machine, and both
converge to `Snap(a, aver[a])`, a function of the provider's state alone:
notifications change latency, never outcome.

Fairness (`FairSpec`): weak fairness on every reconciler step, the discovery
scan, provider recovery, expiry of orphaned leases, handler promotion and
client reconnects; **strong** fairness on claiming each account's pending job.
Notifications get no fairness.

## PROVEN (bounded, exhaustive)

Every pull request runs these through `tests/reconciliation-tla.test.ts`
(4 TLC processes, a few seconds in total).

| Check | Bounds | Distinct states |
| --- | --- | --- |
| `safety` | 1 account, 2 reconcilers (symmetric), 2 provider changes, 1 fault of any kind (crash, outage, live lease expiry, duplicate delivery, handler memory loss), notifications with drop, delay and reorder, discovery scan, offline client | 12,454 |
| `safety-commands` | as `safety` with a cancel command whose response may be lost | 13,850 |
| `liveness-notifications-off` | 1 account, 1 reconciler, 2 changes, 1 fault, no notifications, offline client | 2,034 |
| `liveness-notifications-on` | same, notifications on | 7,806 |

Verify Nightly's coverage suite runs `@libs/billing-harness-ts#formal-nightly`
(`scripts/formal-nightly.ts`, two TLC processes at a time, 25 minutes and 3 GB each; the largest takes about six minutes):

| Check | Bounds | Distinct states |
| --- | --- | --- |
| `nightly-safety-faults2` | 1 account, 2 reconcilers, 3 changes, 2 faults, client | 377,714 |
| `nightly-safety-three-reconcilers` | 1 account, 3 reconcilers, 3 changes, 2 faults, commands | 513,194 |
| `nightly-safety-two-accounts` | 2 accounts sharing reconcilers, the cursor and outages; 2 changes each, 1 fault | 5,466,681 |
| `nightly-liveness-notifications-off` | 2 reconcilers, client, commands, no notifications | 13,946 |
| `nightly-liveness-notifications-on` | 2 reconcilers, client, commands, notifications | 54,654 |
| `nightly-liveness-two-accounts` | 2 accounts, 1 reconciler, no notifications | 129,063 |

### Mutants: each must be rejected

A mutant is the same model with one protocol rule broken; its configuration
must fail with the named property, which shows the property has teeth.

| Mutant | Broken rule | Rejected by |
| --- | --- | --- |
| `mutant-notify-installs` | a delivered notification writes its payload into the projection | `OnlyReadsInstall` |
| `mutant-cursor-first` | the discovery cursor is persisted before the page's obligations | `ScanNeverSkips` |
| `mutant-volatile-obligation` | an accepted notification is held only in handler memory | `Recoverability` |
| `mutant-no-fence` | apply without the lease fence (version gate) | `LocalIsNewestRead` |
| `mutant-complete-first` | the job is marked done before the projection commits | `CrashConsistent` |
| `mutant-no-fairness` | no fairness | `ConvergesEventually` |
| `mutant-no-scan` | notifications off and no discovery | `ConvergesEventually` |
| `mutant-notifications-only` | notifications on, no discovery | `ConvergesEventually` |
| `mutant-any-job` (nightly) | weak fairness only on claiming: any pending job may be taken | `ConvergesEventually` |

### Witnesses: each must be reachable

So that no invariant holds only because its premise never happens:
`witness-stale` (a projection goes stale), `witness-fenced` (a reconciler whose
lease expired is fenced after a newer read was installed),
`witness-lost-response` (a command succeeds and its response is lost),
`witness-quiet-convergence` (with notifications off the projection reaches the
final provider state), `witness-renewal` (a later period is installed).

## TESTED (model-to-code conformance)

`tests/reconciliation-conformance.test.ts` exports traces from TLC and replays
them through `tests/reconciliation-replay.ts` against the real functions on an
in-memory SQLite database with the real billing, auth and outbox schema:

- the counterexample traces of four witness configurations, and
- 40 seeded random traces of depth 40 from `reconciliation-traces.cfg` (`tlc2.TLC -simulate`, seed in the manifest; 1 account, 2 reconcilers, 3 provider changes, 2 faults, notifications on).

Mapping: the provider stub answers from the trace's authoritative state and
fails while the trace says the provider is down. A model `Read` records the
reading for that reconciler, stamped with the step's time (each model step
is one millisecond after the last). A model `Apply` (and a fenced one) runs
`reconcileAccountMembership` with the clock at the step that took the
reading, so production stamps it with its read time, and with the recorded
reading served by its first provider read (the live read for an `active`
reading, the stored-subscription read for an `ended` one); its projections
confirm by re-reading the current authority, as in production. An `ended`
reading for a subscription the account never stored is not reachable through
that function, so it is applied with `applyCurrentMembership`, the primitive
the callback and recheck paths share. Every other model step is a no-op on the
code.

Checked after every model step:

1. **Conformance relation.** The real row equals the provider's state at some
   version between the model's installed read and the provider's current
   version: production is never behind the model and never invents a state.
2. **Idempotency.** Applying the same reading again leaves the row unchanged
   apart from `updated_at`.
3. **Convergence.** When the model has converged at the end of a trace, the
   real row equals the provider's state.

The replay is sensitive: removing both the read-time fence and the confirming
re-read fails a replayed trace; with either one alone every trace still
conforms at the step boundaries.

Other evidence over the same functions: the harness property
`tests/billing-convergence.property.test.ts` (notification policies, provider
outages, convergence through the product harness) and the examples in
`libs/billing-server-ts/tests/membership-refresh.test.ts`,
`membership-recheck.test.ts`, `overlapping-callbacks.test.ts` and
`deleted-callback-race.test.ts`.

## Findings

1. **Notifications cannot be load-bearing.** With discovery removed, one
   dropped notification prevents convergence (`mutant-notifications-only`);
   with discovery present, every configuration converges with notifications
   disabled.
2. **Claiming must be fair across accounts: closed.** A reconciler that may
   take any pending job lets the periodic scan keep one account busy while
   another starves (`mutant-any-job`). Production claims due outbox
   deliveries oldest first by due time, then by delivery id
   (`leaseDueDeliveries` in `pkgs/outbox-shared-ts/src/delivery-claim.ts`;
   `pkgs/outbox-harness-ts/tests/claim-order.test.ts`), and the recurring
   discovery round is one delivery per five-minute slot, so it cannot keep
   an older obligation waiting.
3. **`reconcileAccountMembership` sees only subscriptions it already knows
   or that are live.** It reads the live membership and re-reads every unended
   subscription the account has stored, so it installs an ending of a known
   subscription without any webhook. It cannot discover an ended subscription
   the account never stored; that leaves the projection without a row, which
   grants nothing, so it is harmless for entitlement but is not the model's
   read of every status.
4. **Per-account write fence: closed.** Every projection stores when its
   reading was taken (`billing_subscriptions.read_at`: the caller stamps the
   clock just before its provider read, and `applyCurrentMembership` before
   each confirming re-read), and `BillingSubscriptionRepository.upsert`
   refuses a reading taken before the stored one, as the model's version gate
   refuses an older version. An older reading therefore never overwrites a
   newer one, neither inside one call nor across paths, so a reader never
   observes the projection moving back
   (`libs/billing-server-ts/tests/reading-fence.property.test.ts`: every
   commit order of every reading history keeps the newest reading; regression
   `billing-older-reading-overwrites-newer`). Three provider changes inside
   one call still leave the row behind until the next obligation.

## NOT COVERED

- **The durable job, lease and cursor are implemented but not replayed.**
  Obligations are outbox deliveries (the re-check, checkout settlement and
  each discovery round), claimed oldest first under a 5-minute lease, and a
  delivery commits only while it still holds its lease; discovery's cursor and
  claim generation are `billing_reconciliation_progress`. The provider's
  webhook retries and a client's refresh request remain hints. The replay
  still maps the model's `job`, lease and cursor steps to no-ops, so
  `Recoverability`, `ScanNeverSkips` and `CrashConsistent` are PROVEN for the
  model and TESTED for production only by the outbox and discovery suites
  (`pkgs/outbox-harness-ts/tests/delivery-lease.test.ts`,
  `concurrent-drains.property.test.ts`, and "converges from a crash at any
  point of any scan" in `libs/billing-server-ts/tests/membership-discovery.test.ts`),
  not against the model's traces.
- **Overlapping provider reads.** The fence orders readings by when their
  provider call started, which stands for the model's provider version only
  when the calls do not overlap. Of two overlapping calls, the one started
  later wins even if the provider answered it with the earlier state; the
  other call's confirming re-read then installs the newer state.
- **Discovery is abstract.** The scan over all accounts stands for the
  paginated provider listing plus the pending-checkout fallback, assuming
  together they list every account with any provider state.
- **One subscription per account, one provider.** Resubscription under a new
  subscription id, provider switching, account closure, payments, refunds and
  disputes are not modelled; the replay uses one subscription id.
- **Time is periods.** The recheck grace of 24 hours, trial and delinquent
  statuses and `endsAtPeriodEnd` are not modelled; the permission policy that
  turns a row into access is not checked against `Grants`.
- **The deleted-subscription callback** forces `ended` from the event type
  (`readCallback`); it is consistent with the provider because deleted
  subscriptions are terminal, but it is a notification-derived bit the model
  does not represent.
- **Commands are not replayed.** `cancelMembership` and the provider's
  idempotency-key deduplication are an assumption.
- **The client copy** is atomic in the model; the sync engine's transport is
  covered by its own models (`pkgs/sync-engine-harness-ts/docs/FORMAL_TLA.md`).
- **Bounds.** At most 2 accounts, 3 reconcilers, 3 provider changes and 2
  faults; liveness assumes finitely many provider changes and eventual
  availability. Two accounts with notifications and the offline client
  together, and liveness for more than two reconcilers, are not checked.
- **No refinement proof** relates the TypeScript to the model; the replay is
  evidence over the exported traces only, single account, checked between
  model steps and not inside a call.

## Running

- Pull request checks: `bunx turbo run test --filter=@libs/billing-harness-ts`.
- Deep checks: `bunx turbo run formal-nightly --filter=@libs/billing-harness-ts`
  (one check: `bun scripts/formal-nightly.ts <id>`), or dispatch Verify Nightly
  with `group=coverage`.
- TLC needs `mise install java http:apalache` at the repo root; CI installs it
  through `libs/tools-harness-ts/scripts/task-toolchains.ts`.
