# Data recovery assurance

This addendum revalidates the “Recover the app's data” row in
[readiness](../../../docs/SELF_SERVICE_READINESS.md), against main
`85fa94e25f` on 2026-11-30. Concurrency exception: the shared readiness matrix
is intentionally unchanged; this package owns the addendum.

## Current provider evidence

[Infra run 46390362317](https://github.com/crvouga/gamezilla/actions/runs/46390362317)
succeeded on 2026-11-30. Its Restore drill job started at 09:27:59 UTC and
completed at 09:32:06 UTC. The logs show 78 restored tables, 23,846 account
rows, 20,978 profile rows and 2,000 puzzle catalog rows. The check and removal
steps both succeeded. This is actual provider backup evidence, so the matrix's
claim that provider backups are unverified is stale.

That run checked table presence and aggregate counts. It did not prove exact
contents, saved puzzle continuity, queued device writes or privacy after a
provider cutover. Its production dataset size is evidence for that dataset
only, not a capacity or recovery-time guarantee.

## Stronger isolated checks

The existing [Infra drill](../../../.github/workflows/infra.yml) creates and
removes only the OpenTofu-managed `restore-drill` branch. The verifier uses
read-only credentials for both databases. It never restores over production,
replays writes, changes infrastructure or exposes restored rows through an app.

The verifier now checks attempts, positions, completions and deletion journals
alongside accounts, profiles, spaces and catalog. The regression pins a copy
with zero saved positions and a surviving account/catalog, which previously
passed. A property check covers complete loss of each required table's rows.

Aggregate queries on the isolated copy also reject active attempts whose
current position is missing or belongs to another attempt or owner, and
usable accounts with an active confirmed-deletion receipt in that same copy.
SQLite contract tests run the aggregate queries against literal isolated data
for valid progress, wrong-owner positions, withdrawn positions and a revived
account. These fixtures do not prove a provider restore. Only violation counts
are logged. Connections enforce read-only mode and a
30-second statement timeout. The existing cleanup still runs after failure.

The selected backup must satisfy the existing provider freshness window.
Logs report its recovery-point timestamp, age when verification starts and
verification duration. Duration excludes provisioning, cleanup and cutover;
it is not an end-to-end recovery time. No workflow or PR-gate suite is added.
The scheduled drill gains five table-count queries per database and two
aggregate integrity queries, each bounded by the statement timeout.

## Remaining limits

- Counts detect missing tables and total loss, not partial loss or altered
  history bytes. New SQL assertions require a successful hosted provider
  drill before they count as provider evidence.
- This PR's Infra drill cannot run on its branch: the existing workflow permits
  restores only from main. After merge, dispatch Infra with `restore-drill=true`
  or use the next scheduled drill. No additional provider access was requested.
- Pending writes held only on a device are absent from provider backups.
  Receipt replay, device queue preservation and idempotency need sync recovery
  evidence; these checks do not replay pending writes into the restored copy.
- A backup predates later confirmed deletions. A provider cutover must preserve
  the authoritative current deletion journal and reapply withdrawals and due
  erasures before serving traffic. The application-level recovery scenarios
  exercise that mechanism; this read-only drill does not perform a cutover.
- A missing or unreadable copy fails verification. Production remains untouched.
  Use the failed step's log to distinguish provider readiness, stale backup,
  schema, count and integrity failures; rerun the isolated drill after repair.

Application-level retention requirements remain in
[the privacy spec](../../../specs/runtime/privacy-retention.feature).
Startup telemetry and application saved-data restore implementation belong to
separate maintenance tasks.
