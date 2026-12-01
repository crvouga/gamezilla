# CI budgets

CI duration and deployment throughput are correctness properties of this repository. A run over its budget is a bug, never an operating condition. Every number lives once, in [`libs/tools-harness-ts/ci-budgets.json`](../libs/tools-harness-ts/ci-budgets.json); workflows, tests, the watchdog and the duration report read or are checked against that file. Never restate a budget in prose elsewhere: link here.

## The budgets

| Stage | Workflows | Target | Absolute maximum | Enforced ceiling | Command stop |
| --- | --- | --- | --- | --- | --- |
| `pr` | Verify PR | 30–60 s | 120 s | 120 s | 110 s |
| `release` | Release (push and manual: build, promote, indexes) | 120–180 s | 300 s | 300 s | 290 s |
| `recovery` | Release (recover production after a failed release) | 5–60 s | | 180 s | |
| `rollback` | Release (rollback dispatch) | 30–90 s | | 180 s | |
| `nightly` | Verify Nightly, Verify Full | 15–30 min | 60 min | 45 min | 39 min |
| `health` | Health | 5–30 min | | 40 min | 39 min |
| `reporting` | CI Failure Issues, CI Watchdog, CI Budget Guard | | | 2 min | |
| `scanning` | GitHub-managed CodeQL and Dependabot runs | 1–30 min | | 60 min | |
| `infra` | Infra (apply and restore drill) | 1–10 min | | 30 min | |
| `operations` | Populate (resumable data load) | | | 350 min | |

The absolute maximums are the architectural invariant (`mandatedMaxSeconds`, pinned again in `ci-budgets.ts`). A stage may be stricter than its maximum (Nightly is) but never looser. `infra` jobs time out at 10 minutes (the restore drill at 25) so an apply chain fits its 30 minute ceiling; the watchdog cancels an overdue apply gracefully (`forceCancel: false`: OpenTofu releases its state lock on interrupt and a hard kill would strand it). `operations` is the Populate data load, resumable from its saved cursor, so cancelling it at its 350 minute ceiling loses nothing. Measured history lives in `bun ci:stats` and Health's duration check; do not paste measurements here.

Duration is wall-clock from workflow creation to the final verdict. Queueing, provisioning, setup, dependency restore, execution, reporting, deployment and the production smoke check all count.

## How it is enforced

| Layer | What it does | Covers |
| --- | --- | --- |
| Job `timeout-minutes` | Every job declares one that is at most its stage ceiling | A job that hangs after it started |
| Admission check | The first step of every job reads the run's creation time and fails if the stage's stop has passed (`STAGE_SECONDS`) | Queueing and sequential-job spend: each job inherits what earlier jobs and queues already spent |
| `ci-budget-shell` | Every later shell command runs under `timeout` for the remaining stage time | A command that outlives the stop |
| Closing step | A final no-op step runs under the same shell and fails when the deadline has passed | A run that finished late |
| Watchdog | `ci-watchdog.yml` runs every five minutes, finds every queued, waiting or running run older than its ceiling, cancels it (`force-cancel` two minutes later) and writes a diagnosis naming the queue, job or step that consumed the time | A run that never reached a runner, a stalled runner, a hung job |
| Static policy | [`workflow-budget-policy.ts`](../libs/tools-harness-ts/scripts/workflow-budget-policy.ts) fails the test suite for a workflow outside every stage, a job without a timeout or above its ceiling, a stop that differs from the budget file, a missing admission check, `continue-on-error` that could turn a failure into a pass, a skippable required check, a pull request workflow that does not cancel superseded runs, and a release job that serializes outside the declared section | Drift in any workflow |
| Budget guard | Required check `budget:guard` (`ci-budget-guard.yml`) runs from the base branch and reads the pull request through the API only. It fails a pull request that loosens a budget, edits budget enforcement, removes a required check, or leaves a workflow outside the policy | An agent or person editing the budget, the tests or the workflow that enforces them |
| Health | `ci-duration.ts` reports p50, p95, p99 and maximum of successful runs beside failures, cancellations and incomplete runs, fails on any run over its ceiling and warns when p95 passes 80% of the ceiling | A trend toward a ceiling, before the ceiling |

A cancelled, timed-out, skipped or incomplete required check is never a pass: `verify:end` and `budget:guard` have no job-level `if` (a skipped required check counts as success on GitHub), Verify PR cancels only superseded runs, and the main ruleset requires both checks with no bypass actor.

Changing a budget, the enforcement code or the guard needs two things from a repository administrator: the `ci-budget-decision` label, and a head commit that administrator signed with their own key (GitHub must report the signature `valid`, and a commit GitHub signed on a token holder's behalf, with `web-flow` as committer, does not count). A push after the label lapses it. An agent that holds only a token can neither sign nor satisfy that check. Agents never apply it and never raise a budget, add a timeout exception or weaken a required check to resolve a failure.

### Coverage by run state

| Run state | What stops it or marks it | Proof |
| --- | --- | --- |
| Successful but late | The closing step and admission checks fail it; Health fails on any run over its ceiling | `workflow-deadline.test.ts`, `ci-duration.test.ts` |
| Failed | The job fails; CI Failure Issues files the report | `ci-failure-issues.test.ts` |
| Cancelled | A cancelled required check is not a pass; the watchdog cancels only runs over their ceiling and never a release's recovery job | `ci-watchdog.test.ts` |
| Queued, never started | The watchdog cancels (then force-cancels) it and names the queue | `ci-watchdog.test.ts` |
| Stalled mid-job | `timeout-minutes`, the shell `timeout` and the watchdog | `workflow-budget-policy.test.ts`, `ci-watchdog.test.ts` |
| Timed out | Counts as a failure; `continue-on-error` is refused | `workflow-budget-policy.test.ts` |
| Skipped | No required check has an `if`, so it cannot be skipped into a pass | `workflow-budget-policy.test.ts` |

## When a budget is exceeded

1. The run fails or is cancelled; it can never be green.
2. The watchdog or Health names the bottleneck: queueing (waiting for a runner or concurrency slot), execution (the slowest job and step) or orchestration (serial jobs, setup, restore).
3. The violation is an engineering defect. Fix the workload, the architecture or the infrastructure.
4. Pin regression protection beside the fix.

Never resolve a violation by raising a budget, skipping a required check, moving correctness-critical verification to a later stage or manipulating a measurement.

## Deployment throughput

The pipeline must sustain at least 500 successful production deployments a day with every duration budget intact. `throughput` in the budget file declares the requirement and which jobs are serialized.

- Builds run per commit in parallel (`release-build`, one concurrency group per SHA).
- Only promotion is serialized (`release-promote`, group `deploy-promote`, never cancelled in flight). GitHub keeps one running and the newest pending run per group, so a burst collapses to its newest commit and an older commit can never wait behind newer work.
- Promotion is ordered: it compares the candidate commit with the commit of the live version and deploys only a commit that is ahead of it. An older or identical commit is skipped as superseded. A commit whose relationship cannot be established deploys nothing and fails.
- Promotion is one atomic Cloudflare deployment call followed by a health check; a failing health check rolls back to the previous version within `throughput.rollbackSeconds` (30 s).
- Database migrations stay expand-only and run before promotion, so the previous version keeps serving while they apply and a rollback never needs a schema change.
- The capacity model ([`deployment-capacity.ts`](../libs/tools-harness-ts/scripts/deployment-capacity.ts)) checks the declared serialized section against 500 deployments a day (at most 50% utilized) and simulates sustained and burst arrivals; [`deployment-capacity.test.ts`](../libs/tools-harness-ts/scripts/deployment-capacity.test.ts) shows a whole release behind one slot (about 141 s median) would be over 80% utilized and fail. The model needs no production deployment.

## Limits of the platform

- GitHub schedules cron on a best-effort basis; a five-minute watchdog can run late. Health also sweeps for overdue runs (`ci-watchdog-cli.ts --sweep`), as does every Release's index job, so a run is cancelled within about one Release or one cron cycle, whichever comes first. The in-job admission check, `timeout-minutes` and the closing step do not depend on any of it, and a cancelled or pending run cannot merge.
- GitHub can leave a run it owns stuck in `queued` and answer every cancel with HTTP 409 (a CodeQL run has sat queued since 2026-11-21). The watchdog reports such a run on every pass without failing, and cancels it the moment GitHub allows.
- Before its first job starts, a run executes no code of ours. A run waiting for a runner is only observable and cancellable from outside: that is the watchdog's job.
- `pull_request_target` is allowed for exactly one workflow, the guard, which checks out the base branch only and never runs pull request code (`workflow-pinning.test.ts`). It is the only mechanism a pull request cannot edit; everything else a pull request can change is also covered by the guard's comparison.
- A signature proves possession of the administrator's key, not intent: if an agent could use that key it could authorize. Keep the signing key off agent machines (a hardware key or a separate account).
- GitHub provisions the runner for the manual rollback dispatch. The rollback script's traffic switch and verification stay within 30 s; runner start is outside the repository's control. Automatic rollback runs inside the promotion job and has no provisioning cost.
- Release and Infra run only from `main`, so a change to them is first exercised in production. Their logic is unit-tested with fakes and property tests and every step fails closed.
