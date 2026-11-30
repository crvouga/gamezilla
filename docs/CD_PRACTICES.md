# Continuous delivery requirements and audit

The [MinimumCD practices and their principles](https://beyond.minimumcd.org/docs/reference/practices/)
are mandatory, without exceptions. This requirement supersedes earlier accepted
risks in the repository's delivery policy. A written policy, passing unit test,
or successful deployment alone does not establish compliance. Missing, failed,
stale, or incomplete evidence is not a pass.

The [CI stage policy](CI_STAGE_POLICY.md) records the pipeline's current
implementation. The [duration budgets](CI_REQUIREMENTS.md#hosted-duration-budgets)
remain requirements. Improve selection, caching, task size, and execution to meet
both contracts. Do not skip a deployability criterion to meet a duration budget.
Do not add manual approvals, rerun failed tests unchanged, or waive a finding.

All feature work stops when trunk's build is red. Repair, recovery, and work that
restores the delivery contract take priority. Integrate tested slices into main
daily. Keep a single trunk, remove merged branches, and use the same automated
delivery path for forward releases, hotfixes, and rollback.

## Audit on 2026-11-30

Overall verdict: **NOT COMPLIANT**. This change closes specific gaps. It does not
certify the pipeline or turn the remaining gaps into accepted risks.

| Reference practice | Evidence and remaining requirement |
| --- | --- |
| [Continuous integration](https://beyond.minimumcd.org/docs/reference/practices/continuous-integration/) | PR checks run before merge. The current Release does not automatically test the actual merged commit. Recent [Nightly](https://github.com/crvouga/gamezilla/actions/runs/46432783663) and [Health](https://github.com/crvouga/gamezilla/actions/runs/46417970157) runs failed. Restore a green trunk and enforce the stop-work rule. Daily integration needs contributor history evidence. |
| [Trunk-based development](https://beyond.minimumcd.org/docs/reference/practices/trunk-based-development/) | PRs target main and merged branches are deleted. This change requires verification against current main and removes its administrator bypass. Infra must apply the declarations before the live settings satisfy them. Branch lifetime and daily integration need continuing observation. |
| [Single path to production](https://beyond.minimumcd.org/docs/reference/practices/single-path-to-production/) | Release handles forward deployment and rollback on main. This change rejects local deployment entrypoints and other workflow contexts. These guards prevent accidental side paths; they do not authenticate environment variables. Credential isolation is a confirmed gap: `tofu/stacks/bootstrap/main.tf` trusts every repository OIDC subject, and `tofu/modules/ci-identity/main.tf` grants that identity project-wide admin. PR verification uses the same identity, and branch Health explicitly reads production secrets. Restrict secret-store trust and roles, then verify deployment records. Infra remains the code-owned path for infrastructure. |
| [Deterministic pipeline](https://beyond.minimumcd.org/docs/reference/practices/deterministic-pipeline/) | Frozen dependency installation, pinned tools and action SHAs, and injected runtime I/O exist. Repeatability of final artifact bytes and verdicts has not been demonstrated. Hosted runner labels alone do not pin their image contents. Remove flaky failures and capture every input that can alter an artifact or verdict. |
| [Definition of deployable](https://beyond.minimumcd.org/docs/reference/practices/definition-of-deployable/) | `ci-stage.ts` selects narrow PR tasks; `pr-selection.ts` can omit reached tasks that exceed its execution budget. Security, integration, critical journeys, performance, and reliability evidence is not all enforced before production. Make every required criterion authoritative for the exact artifact, with successful unchanged results reused by input identity. |
| [Immutable artifacts](https://beyond.minimumcd.org/docs/reference/practices/immutable-artifacts/) | Release uploads one final bundle and deploys the resulting Worker version. However, the production bundle embeds environment-specific inputs and is built after the PR verdict. Build once, validate the final artifact, record its digest and provenance, and promote those same bytes without rebuilding or modifying them. |
| [Production-like environments](https://beyond.minimumcd.org/docs/reference/practices/production-like-environments/) | Env-agnostic OpenTofu modules and dev/prod env files exist. This does not prove a production-like pre-production stage tests the release artifact before promotion. Establish automated parity evidence for the Worker, database, Durable Objects, bindings, migrations, and representative data. |
| [Rollback](https://beyond.minimumcd.org/docs/reference/practices/rollback/) | Automated recovery and workflow dispatch exist. This change shares bounded health checks across release, automatic recovery, and requested rollback, and checks both hosts after recovery. The deterministic regressions verify failure handling. A regular hosted recovery rehearsal and observed recovery duration are still required. |
| [Application configuration](https://beyond.minimumcd.org/docs/reference/practices/application-configuration/) | Source-owned application rules exist, while the client build also consumes environment-specific origins and identity. Audit every configuration input, separate deployment-specific values from application behavior, and prove promotion does not mutate the artifact. |

Evidence above describes the audit revision, not later revisions. The source
checks are in `libs/infra-server-ts/tests/` and
`libs/infra-shared-ts/policy/git-hygiene-test.rego`. Runtime enforcement is in
the release entrypoints and `libs/infra-server-ts/src/release-health.ts`.

## Remediation order

1. Land and apply the protection changes through Infra. Separate verification
   credentials from production credentials and restrict their OIDC subjects and
   secret-store permissions before claiming a single authenticated release path. Verify the live ruleset
   has no bypass actors and requires current-main checks. Verify environment
   bypass is disabled. Do not administer these settings outside OpenTofu.
2. Restore the failing Nightly and Health checks. Pin each defect as a regression
   and keep the corresponding failure visible until its checks pass.
3. Define and enforce all pre-production deployability evidence for the merged
   revision. Preserve the duration budgets by measuring the hosted dependency
   graph, restoring valid cached results, and splitting expensive work.
4. Separate environment inputs, produce an immutable artifact, and add automatic
   validation and promotion through a production-like environment. Bind every
   verdict and promotion to that artifact's digest and source revision.
5. Automate periodic recovery rehearsals and continuing evidence for branch
   lifetime, daily integration, reproducibility, parity, and duration limits.

The existing `ci-duration.py` reports successful creation-to-verdict percentiles,
sample counts, failed and cancelled runs, skipped and incomplete runs, and
ceiling breaches. Its report is operational evidence, not a substitute for
the missing deployment stages. No new full gate is enabled by this change;
its hosted duration and artifact identity must be established first.

## Review of the first remediation unit

Claude Opus 5.5 reviewed the source and decision trail. The review found an
outdated deployment-command assertion, a guard that ran after task admission,
conflicting branch-update guidance, and the credential-isolation gap above.
The assertion and guidance are corrected, and the Release runner now validates
its context before credentials or dependent tasks run. Credential isolation and
the other architecture gaps remain open. A passing focused test is not evidence
that those gaps are resolved.

The hosted duration report also found existing target and ceiling breaches.
Read its generated outcome counts alongside successful percentiles; no timing
exception is accepted. No hosted before-and-after result for this change is
claimed. The early-context guard is a new boundary check with example coverage;
no unsafe pre-change production command was executed to demonstrate failure.
