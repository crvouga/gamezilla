# CI stage policy

The [mandatory delivery practices and audit](CD_PRACTICES.md) define the required
contract. This document records the current implementation and its known gaps.
It does not establish compliance or authorize exceptions.

The current PR gate checks affected work. Release ships what merged without
testing it again. Nightly currently owns integration, critical browser journeys,
the broad Storybook matrix, and deep checks. Each stage reuses successful Turbo
results for identical inputs.

| Pull-request task | Why it cannot wait |
| --- | --- |
| `tc`, `lint` | `main` must compile and keep its boundaries; Release builds from it. |
| Affected unit tests | Run short source-only unit tests of the change. Overflow runs in Nightly. |
| `verify:secrets` | A credential that reaches `main` has leaked. |
| `verify:actionlint` | A workflow that does not parse cannot run Release, so nothing would report it. |
| `ci:technology-footprint` | A new language, package manager, service or heavy package costs every later install and verification; it is cheapest to refuse before merge (cached, under a second). |
| Changed source files | The [source comment check](../libs/tools-harness-ts/scripts/verify-source-comments.ts) and [configuration check](../libs/tools-harness-ts/scripts/config-comments.ts) enforce the repository’s comment policy before the affected package checks run. |

Compliance gap: a pull request that breaks a check it skips can merge green and
ship. Smoke checks and later Nightly or Health runs do not replace the missing
pre-production evidence. A branch diagnostic can expose failures during
remediation: `gh workflow run verify-nightly.yml -f group=gate
--ref <branch>`.

## Workflow audit

| Workflow and triggers | Responsibility and dependencies |
| --- | --- |
| Verify PR: pull request to main | One job, `verify:end`, runs the affected PR checks. New pushes cancel superseded runs. |
| Verify Full: reusable call from Nightly | Plan uncached tasks, execute shards and aggregate their verdicts for the requested stage. |
| Release: main push or manual dispatch | `release-build` (concurrent per commit; skips a commit main has already passed): build and `wrangler versions upload`. `release-data` (group `release-data`, one at a time, newest pending wins): claims the run number as the commit sequence in the `kv` table and, only when no higher sequence is recorded, runs the expand-only schema migration and the data publishers (`migrate:packs`, puzzle catalog, permission policy, billing offer). `release-promote` (group `deploy-promote`, no workspace install, after build and data): reads the live commit from the deployment history, orders the candidate against it with the GitHub compare API, switches 100% of traffic with one Cloudflare deployments call only when the candidate is ahead, smoke-checks `/api/health` on the apex and API hosts on failure rolls back to the previous version (traffic switch plus verification within 30 seconds), and after a verified switch applies the cron schedules declared in `apps/product-ts/wrangler.toml`. `release-indexes` reconciles workload indexes beside promotion. `release-promote-migration` is the rare serialized path for a version that adds a Durable Object migration (`wrangler deploy`). `release-recover` runs after a failed release and rolls back only if production does not answer ok. A `rollback` dispatch runs a separate job (own concurrency group, no workspace install) that only redeploys a version. Keep the newest pending promotion; never cancel an active migration or deploy. |
| Infra: main push touching `libs/infra-shared-ts/tofu/**` or the plan policy, or manual dispatch | Repository policy and alerting, the shared fleet, then production's foundation, edge and worker retirement, each through `scripts/tofu.ts` (plan, policy, backup, apply). |
| Verify Nightly: daily at 10:23 UTC or manual dispatch | Complete catalog at nightly depth plus random, browser, visual, coverage and performance groups. Groups run independently. Manual `all` gives a complete verdict; individual groups give diagnostic verdicts. |
| Health: daily at 06:41 UTC or manual dispatch | Live probes, critical journeys, infrastructure/repository drift and historical SLO checks. Builds and promotes nothing itself; `health:reconcile` requests a Release of `main` when production is behind it. Historical SLO debt cannot block a corrective release. |

`verify:end` remains the required status. The declared main ruleset requires
verified PRs against current main with no bypass actors. SHA-pinned actions,
fresh Ubuntu runners, a read-only default token, and the protected production
environment remain. Infra applies the declarations after merge.

## Blocking check classification

A mergeable change passes the affected PR checks. A released version must also
answer `/api/health` with `{ "status": "ok" }` on the apex and API hosts within
about a minute of taking all traffic, or Release redeploys the version it
replaced. That is the current release bar; it does not establish that every
feature, visual state or performance case is correct.

Manual branch diagnostics retain the broad gate. Nightly runs repository-wide lint and type checking, unit and model suites, integration and the rotating browser corpus. Health runs the live probes, the critical journeys, full multiplayer games, feedback and indexing probes, and infrastructure drift against production.

Durable room namespace preservation and Durable Object class retention are checked by the release itself (`apps/product-ts/scripts/deploy.ts`); stateful-resource plan policy by every apply in Infra. A version that adds a Durable Object migration cannot be uploaded (Cloudflare applies migrations only on `wrangler deploy`), so that release ships with `wrangler deploy`: still atomic, but rolling back past it keeps the migration.

## Nightly-only groups

The shared Nightly runs the gate at deeper budgets. Numbered games-harness spec partitions rotate over four UTC dates. The creation date fixes the turn, including on reruns. Dispatch Verify Nightly with `group=gate` to request every partition at Nightly depth. Nightly also runs these groups:
fresh-seed property runs, deterministic fuzz, database-index mutation testing,
real-browser stack integration, Storybook browser/MCP verification,
coverage, room/sync/Pong benchmarks and SQL performance checks.

Nightly keeps all drawn Quint traces, five times the pinned property budget, reports,
seeds and replay instructions. The existing Linux/native/POSIX scope is unchanged;
this change does not claim to add Apple or POSIX suites that CI never ran.

The ending job fails on any missing or unsuccessful selected group. A failing full
main run creates or updates one issue assigned to `CI_TRIAGE_OWNER` (repository owner
by default), with commit, run, artifacts and reproduction commands. Security/data-loss
findings are P1 for immediate containment; other regressions are P2 for next-working-day
triage. Every later red night updates the still-open issue; only a complete green main
run closes it. Failed issue API calls now fail visibly instead of being ignored.
Targeted diagnostics cannot close the issue. Owners must fix findings or explicitly
track them; pin regressions in their gate suites, which every pull request then runs.
Automation exposes persistent failures; it cannot guarantee human triage.

## Reuse, installation and deployment artifacts

Bun installs from the frozen lockfile straight from the registry, not from an archived node_modules tree or download cache.
Generation artifacts are separate from verification verdicts. Installation happens
before secrets injection. Gate shards and the fan-in install the complete pinned
toolchain at every profile, since they run the same catalog. The planner retains the pinned browser fingerprint
so cached tests use the same execution identity as their workers.

Turbo hashes source, dependency edges, declared environment and outputs. The planner
restores successful immutable results; unchanged work is not re-executed merely because
a PR became a main commit. Plan/evidence transfers remain scoped to the run; no artifact
is selected by a mutable branch name or a "latest successful" verdict. Reports are
nightly-owned; short-lived PR transfer artifacts are deleted after aggregation.

The production client embeds its origin and commit identity. A generic PR
bundle is therefore not the production artifact. Release builds the final
bundle with Turbo (cached for identical inputs), validates its generated
distribution, then uploads that output without an intervening rebuild. No new
cross-run privileged artifact download or cache trust mechanism is introduced.

PR code receives no production credentials. Fork PRs still fail closed at credentialed
setup; automatic fork verification without secrets is an existing limitation, not a
new privileged trigger. The existing remote-cache credential is trusted repository
infrastructure, shared with authorized contributors; this change does not extend its
trust to fork artifacts. Keep its scope restricted and rotate it through existing tools.

Rollback sends all traffic to an earlier version: `release-promote` does it
automatically when the smoke check fails (one Cloudflare call plus at most two
verification probes per host; `rollbackWorstCaseSeconds` in
`libs/infra-server-ts/src/release-health.ts` proves the 30-second bound, which
excludes GitHub's runner provisioning for the manual dispatch), and `gh workflow run deploy.yml -f rollback=true
[-f version_id=<id>]` does it by hand with one Cloudflare traffic-change API call and health validation from a job
that installs nothing from the workspace and has its own concurrency group
(empty `version_id` is the newest earlier version no rollback moved away from). Each Release writes the released and previous version
ids to its job summary. Migrations are expand-only, so an earlier version runs
against the newer schema; never reverse a migration or delete state to roll
back code. A fix still lands as a reviewed revert or fix PR.

## Release promotion and what is not yet validated

Promotion is atomic (one Cloudflare deployments call) and ordered. The live
commit is read from the deployment history, the shape rollback already relies
on: the newest deployment of the live version whose `workers/message` is a
commit SHA (releases and promotions write the SHA, rollbacks write `rollback
...`, so a rolled-back production reports the commit its version shipped with).
The candidate is compared with that commit through the GitHub compare API;
identical or older candidates are skipped, diverged or unorderable ones fail
without deploying. When no deployment names the live version's commit (an
empty history, a deployment made by hand, a history the API truncated), nothing
can order the candidate, so the first promotion is accepted: refusing would
leave production unable to ever recover. `promotion-history.test.ts` pins this.

Data is ordered structurally. The GitHub run number is the commit sequence (runs
are created in merge order and a rerun keeps its number). `release-data` is the
only job that writes data, runs one at a time, records the highest sequence it
has claimed before writing anything, and publishes nothing when a higher
sequence is already recorded, so an older build never writes after a newer one,
however builds overlap or are rerun; shipping jobs wait for `data=applied`.
`release-order.test.ts` interleaves builds in every order.

The cron schedules in `wrangler.toml` are applied by the promotion after the
traffic switch is verified (so a rolled-back release never changes them) and
only when they differ from the live schedules. Routes and custom domains are
not in `wrangler.toml`; OpenTofu's edge stack owns the custom domains.

The hosted Release runs only on `main`, so the unit, property and
fake-Cloudflare tests are the evidence before the first live run, and the first
live run is production; the automatic rollback and `release-recover` are the
mitigation.

## Redundancy and expected improvement

Release reuses cached PR and Nightly successes for its build. Build prerequisites and identical dependency tasks remain
deduplicated by Turbo, so a change executes only what its inputs reach. A change to a
hub package reruns its dependents' gate tasks, sized into up to 64 shards. Superseded
pending releases no longer consume deployment work.

Unresolved compliance gap: checks omitted before deployment, merge interactions,
live environment failures, and findings from nightly-only groups can reach
production. Automatic rollback and later triage reduce the damage but do not
satisfy the missing pre-production criteria. Remediation follows
[the mandatory delivery practices](CD_PRACTICES.md#remediation-order).

## Authoritative references

- [GitHub workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) defines permissions, required-check triggers and concurrency. Default pending-run replacement is used only where stale work may safely be superseded.
- [GitHub deployment controls](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments) supports serialized deployments and environment protection.
- [GitHub dependency caching](https://docs.github.com/en/actions/concepts/workflows-and-actions/dependency-caching) distinguishes reusable dependencies from outputs and describes cache access scope.
- [GitHub artifact attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations) explains artifact provenance. This pipeline retains its existing build-and-deploy job boundary rather than introducing unverified cross-run artifact promotion.
- [Turborepo caching](https://turborepo.dev/docs/crafting-your-repository/caching) requires correct inputs and outputs for deterministic reuse.
- [Google SRE release engineering](https://sre.google/sre-book/release-engineering/) and [release safety](https://sre.google/workbook/canarying-releases/) support automated reproducibility, staged rollout, observable health and recovery. The stage selection above is an engineering judgment for this codebase, not a universal minimum-check checklist.

## Hosted PR throughput diagnostic

Dispatch Verify Nightly with `group=pr-load` and a JSON array of full commit SHAs in
`pr-load-revisions`. Each revision must belong to the history of main. Use the batch command to verify the number of distinct revisions before dispatch.
The report checks the number of GitHub jobs, accounts for failures, and writes
the observed timing and utilization percentiles under `.cache/pr-load-reports/`.

```sh
bun libs/tools-harness-ts/scripts/pr-load-report.ts dispatch 10 --base origin/main
bun libs/tools-harness-ts/scripts/pr-load-report.ts report RUN_ID 10
```

For a load sweep, submit separate batches of 1, 10, 25, 50 and 100 distinct revisions.
Wait for each batch to finish before dispatching the next. Repeating the diagnostic
on the same ref supersedes the previous run. Record the run IDs and exact revisions.

GitHub's Jobs API supplies job creation, start, setup and completion timestamps.
Each worker retains one small `pr-load-<sha>/metrics.json` artifact for three days.
It records the gate exit code, plan and execution durations, cache counts, process-tree
CPU seconds, CPU utilization relative to available cores, peak process RSS and
the runner's peak used-memory fraction sampled once a second. A missing timing
phase means the driver did not report it. Count failed and missing samples in the
batch outcome. Throughput is successful jobs divided by time from dispatch to
last worker completion. Standard hosted runners on this public repository incur
zero GitHub Actions compute charges. External service and storage charges are separate.

The diagnostic uses the source tree and pinned dependencies of each merged revision.
A shared remote cache can already contain verdicts from its original PR.
Each secret scan covers the sampled commit. Production PRs scan their actual commit
range. Shipping latency requires a successful
production Release and cannot be inferred from the diagnostic.
