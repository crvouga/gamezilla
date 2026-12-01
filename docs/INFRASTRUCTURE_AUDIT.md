# Infrastructure and release audit

Audit of 2026-12-01. It records what was measured, what was changed, and what
remains open. The rules are in [`AGENTS.md`](../AGENTS.md#hard-rules); the
resources and why are in [`README.md`](../README.md#infrastructure). Each claim
carries its evidence class: **measured** (a hosted run or a command),
**tested** (an automated test pins it), **read** (found in the source, not
exercised) or **target** (a goal nothing enforces yet).

## Release incident

Production stayed on the 12:10 UTC release until 12:56 UTC. Two separate
defects (**measured**, from the run logs):

1. **The 12:13 release did not promote.** One 10 s timeout on the GitHub commit
   comparison aborted the promote job. The build was good and the next push carried
   it, but a read-only call had no retry. Reads on the promotion path now make up
   to three attempts; the traffic switch is never retried (**tested**,
   `promote.test.ts`).
2. **Eight consecutive releases (12:32 to 12:52 UTC) failed in `release-build`** with
   `ReferenceError: Bun is not defined`. #1475 bundled the SQLite workers with
   `Bun.build` inside a Vite plugin, and `vite build` runs under Node. No pull
   request check builds the product, and the unit tests ran under Bun, so the change
   merged green. Production kept answering throughout, so nothing was rolled back;
   releases simply stopped. The workers now bundle through Vite's own API, and two
   tests run under real Node and fail on the old code with the production error. The
   first Release on the fix (#1490) succeeded in 138 s.

**Still open:** the pull request gate does not build the release artifact. The
Node-run test above closes this class for the Vite configuration, not for the
rest of the build. Building the artifact once in the pull request gate and
promoting those bytes is blocked by a real constraint: the production bundle
embeds production-only identity inputs, and pull request code is untrusted and
must not read production secrets ([CD practices](CD_PRACTICES.md#audit-on-2026-11-30)).

## Release duration

**Measured** over the 60 most recent Release and 40 most recent Verify PR runs
at the start of the audit (successful runs, creation to verdict):

| | p50 | p95 | worst | failed |
| --- | --- | --- | --- | --- |
| Verify PR | 79 s | 97 s | 110 s | 7 of 40 |
| Release | 121 s | 206 s | 267 s | 10 of 60 |

Critical path of a successful Release: build job (checkout 5 to 8 s, setup 28 to
35 s, build 25 to 45 s), then promotion (18 to 26 s). The index job started after
the build and was the last to finish by 13 to 47 s in the two runs inspected, with
the watchdog sweep taking 3 to 32 s of it. Setup is already cached (tool cache
3.6 s, `bun install` about 6 s); no cheap fixed cost is left there. Reaching a
Release under 60 s needs the build moved out of the release path, which the
constraint above prevents today. The sub-60 s goal is a **target**, not a result.

## Infrastructure as code

**Read:** 70 OpenTofu resources in five stacks (`bootstrap`, `fleet`,
`foundation`, `edge`, `restore-drill`): Grafana 26, GitHub 14, Infisical 9,
Cloudflare 9, PlanetScale 7, other 5. One tool, one state, applied only by
`infra.yml`.

### Declared elsewhere on purpose

| What | Owner | Why it is not in OpenTofu |
| --- | --- | --- |
| Worker script, assets, Durable Object bindings and migrations, cron | `apps/product-ts/wrangler.toml`, released by `deploy.yml` | A release is a Worker version; OpenTofu cannot upload one atomically with the code. `assertEnvAgnostic` keeps routes, Hyperdrive and per-environment values out of it. |
| Root provider credentials | Hand-seeded into the shared secret store | A provider cannot create the credential it authenticates with. Unavoidable. |
| Secret store project | `global.tfvars.json` ids | The project predates the stack. |
| PlanetScale backup schedule | Provider default (every 12 h, kept 2 days) | Not declarable through the provider. Monitored: Health fails when no backup started in 26 h, and a twice-weekly drill restores the newest one. |

### Open gaps (read, not fixed)

1. **CI identity is over-trusted.** `stacks/bootstrap/main.tf` trusts every
   repository OIDC subject (`...:*`) and `modules/ci-identity/main.tf` grants the
   identity the project `admin` role. Verification and release share it. The fix
   is two identities (production environment on `main`; pull requests read-only on
   `dev`) with the subject narrowed to claims. It is not done here because the
   Infra workflow applies it on merge, and a wrong subject locks every workflow
   out of the secret store with no way to repair it from CI.
2. **Drift coverage.** Health checks the repository policy, alert delivery, and
   the `foundation` and `edge` stacks of production. The `fleet` stack is now added
   (it is applied from CI but was unchecked). Full `bootstrap` is applied only from
   a workstation and is not checked. Nothing lists provider resources and compares
   them with state, so a resource created by hand and never imported is invisible.
3. **`no-infra-outside-tofu.grit` is a string match** on five path fragments. It
   does not see Cloudflare Workers or deployments endpoints, `wrangler`
   subcommands, or `vercel tokens`. The release path (`promote.ts`, `rollback.ts`,
   `worker-release.ts`) and `turbo-token-rotate.ts` mutate through those, which is
   by design for the release path, but nothing stops a new script doing the same.
4. **Two writers of one cron.** `wrangler triggers deploy` and `promote.ts` both
   apply the schedules from `wrangler.toml`.
5. **Shared secrets have two owners** for the `bootstrap` and derived names:
   OpenTofu and `secrets-reconcile-shared.ts`.
6. **`libs/infra-server-ts/scripts/lint-tofu.ts` runs nowhere.** Pull requests
   run `conftest` and `tofu fmt` on the repository module only; `tofu validate`
   and `tflint` do not run before merge.
7. **Dead policy entries** in `policy/stateful.rego` (`deletable` types no module
   declares). Harmless, and they widen what a plan may delete.
8. **State backups are never restored.** The drill restores PlanetScale data, not
   OpenTofu state.

## Mixed-version and rollback properties

Not audited in this pass: Durable Object eviction, WebSocket resume, schema
reconciliation compatibility across supported rollback versions, and the TLA+
model of the promotion protocol. The release stages already serialize promotion,
compare commits so an older release cannot overwrite a newer one, and roll back
by one Cloudflare call; those properties are covered by the existing release
tests (**tested**), not by a formal model. No claim is made here that they hold
under every interleaving.
