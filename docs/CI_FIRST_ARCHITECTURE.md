# CI-first architecture

What the application, its dependencies and its tooling were changed to make the
[hosted duration budgets](CI_REQUIREMENTS.md#hosted-duration-budgets) hold with
headroom, the measurements behind each change, and what is left for a person to
decide. Enforcing the budgets is the CI workstream's job; this is the other half:
an application that is cheap to install, verify and change.

## Where the time goes

Measured on the last 100 Verify PR runs (2026-12-01), creation to verdict, successful
runs only (66 of 100; 31 failed, 3 were cancelled by a newer push):

| Stage | p50 | p95 | max | Budget |
| --- | ---: | ---: | ---: | --- |
| Verify PR | 78 s | 105 s | 113 s | target 60 s, ceiling 120 s |
| Release | 141 s | 215 s | 298 s | ceiling 300 s |
| Verify Nightly | 297 s | 1008 s | 1008 s (13 green of 100) | ceiling 3600 s |

A PR run is runner start and budget check (about 3 s), checkout (7–12 s), setup (28–37 s) and
the gate (23–40 s). Setup is the largest fixed cost and it is dominated by the
dependency payload: restoring Bun's download cache is a 513 MB archive that takes 12 s
to download and unpack, and `bun install` follows.

The spread of the gate is the structure of the workspace, not the edit. Joining each of
the 26 most recent successful PRs to the packages it touched:

| Edit touches | Runs | Median | Slowest |
| --- | ---: | ---: | ---: |
| `pkgs/ui-root-client-ts` | 8 | 96 s | 113 s |
| anything else | 18 | 76 s | 102 s |

`@pkgs/ui-root-client-ts` was the most-changed package (8,184 file changes since
2026-10-15) and a hub: every edit to any of its 476 files reran the `lint`, `tc`
and `test` of 81 packages. It also failed its own `hub-size` gate on `main` (476 files,
limit 475), which is part of why Nightly was red.

## Changes made

### 1. The design system no longer carries the game screens

`@pkgs/ui-root-client-ts` holds the primitives every screen uses (Stack, Surface, Text,
Button, modals, the app frame). The rest of what was in it is specific to playing a game
and is imported only by the game clients, so it moved out, in three layers that depend on
each other in one direction:

| Package | Holds | Files | Reruns per edit |
| --- | --- | ---: | ---: |
| `@pkgs/ui-root-client-ts` | design system | 333 (was 476) | 84 |
| `@pkgs/game-ui-client-ts` | the game frame: screen, session layout, player bar, setup, play, result, tile, menu | 74 | 55 |
| `@pkgs/game-board-ui-client-ts` | the boards: cells, discs, paths, tiles, words, cards, paddles, trails, direction pad | 49 | 43 |
| `@pkgs/space-ui-client-ts` | the space shell, launcher and templates | 21 | 51 |

Of the 552 commits since 2026-10-15 that touched `@pkgs/ui-root-client-ts`, 224 (41%)
touched only files that moved. None of those reruns the 84-package cone any more; a board
edit reruns 43 packages and the game-frame and space edits 55 and 51. The cache-hygiene
gate passes again on `main`.

Behaviour is unchanged: the same components, the same props, the same stories (Storybook
finds stories by walking every `-client-ts` package) and the same tests, now in the package
that owns the component. The moved components keep the design-system profile of the
design-vocabulary lint. Fixtures shared by stories are exported as `<package>/fixtures/*`.
Five stories of core components (`app-bar`, `app-frame`, `metric-strip`, `preview-card-grid`,
`preview-thumbnail`) used a game component as sample content; they now use a core stand-in
so the design system does not import the game layers.

`game-ui` and `space-ui` are accepted hubs (`cache-hygiene.json`): every game client uses
the frame, and the space templates have one dependent, `@libs/spaces-client-ts`, which
already reruns 48 packages. They cannot rerun fewer without removing the product's
structure, and they take the churn off the 84-package cone.

### 2. Dependencies

A clean `bun install` went from 1,730 MB and 726 packages to 1,398 MB and 713:

- `@pkgs/ui-quality-check-server-ts` and `-shared-ts` removed. No workspace package,
  workflow or Turbo task consumed them (the README already listed them as outside every
  workflow). They installed 290 MB of `onnxruntime-node`, needed a Python toolchain to export
  their model, carried 10 pinned regressions and a 351 MB model, and drew Dependabot pull
  requests that each ran Verify PR.
- `@antithesishq/bombadil` (42 MB) was declared at the root and imported nowhere.
- `.nvmrc` pinned Node 22 while `mise.toml` pins Node 26.

Bun does not record `libc` in `bun.lock`, so every musl twin of a native package is installed
on glibc runners (Biome, jscpd, Rolldown, oxlint, lightningcss, sharp-libvips: about 330 MB).
There is no supported way to skip them without patching, which the repository forbids.

### 3. One language

Python is gone from the repository outside third-party agent skills. `ci-duration`,
`config-comments`, `pr-load` and `pr-load-report` are Bun scripts with tests; an unreferenced
evidence indexer was deleted. Verify PR no longer calls `python3`. The remaining non-TypeScript
source is the Swift client and clock package, the macOS-only C process probe of the dev-owner
tool (`sysctl` is not reachable from TypeScript) and the workspace shell hooks.

### 4. Guard against regrowth

`bun run ci:technology-footprint` (`@libs/tools-harness-ts#ci:technology-footprint`, in the
complete verification, under a second, cached) fails on:

- a tracked source file in another language, or a manifest of another package manager or a
  container file;
- a `mise.toml` tool, OpenTofu provider, Worker binding or database or queue client that
  `libs/tools-harness-ts/technology-footprint.json` does not list with a reason;
- a workflow line that calls another runtime or package manager;
- an installed package over 20 MB that is not listed with a reason.

Every failure says what to do. The policy file is the justification record; adding to it is
the explicit approval. The existing `language-boundaries`, `package-names`,
`cache-hygiene` and `deps:cycles` gates cover package boundaries, hubs and cycles.

## Requests for the CI workstream

These touch workflows or the CI stage list, which that workstream owns.

1. **Add `@libs/tools-harness-ts#ci:technology-footprint` to `PR_TASKS`** in
   `libs/tools-harness-ts/scripts/ci-stage.ts`. It is cached and runs in under a second, and
   a new language or service should be refused before merge, not at night.
2. **Install less in Verify PR.** `bun install --frozen-lockfile --filter '!<package>'` works
   with the frozen lockfile. Remaining packages with heavy installs that a pull request rarely
   needs: `jscpd` (94 MB, nightly report only), `ffmpeg-static` (76 MB, evidence videos),
   `@cloudflare/workerd-linux-64` (134 MB, only for tasks that run the Worker). Setup is the
   largest fixed cost and scales with this payload.
3. **Drop `ONNXRUNTIME_NODE_INSTALL` from `.github/actions/setup`**; the package that needed
   it is gone.
4. **Shallow checkout.** `fetch-depth: 0` with `filter: blob:none` costs 7–12 s. The PR gate
   needs the merge base only; fetching the base and head commits by SHA at depth 1 plus
   `git merge-base` through the API likely avoids most of that.
5. **Release and Health ceilings.** `ci-duration.ts` and `docs/CI_REQUIREMENTS.md` still hold
   Release at 600 s and Health at 2,400 s; the target in force is Release 300 s.
6. **77 of the last 100 Nightly runs failed** (13 green). It cannot gate a merge, but the
   cache-hygiene failure is fixed here; the remaining causes are not application structure.

## Needs a decision

Nothing below was changed; each is a product or infrastructure tradeoff.

| Candidate | Cost it carries | Why it may be worth removing | Why it may stay |
| --- | --- | --- | --- |
| Swift iOS client and `clock-shared-swift` | A second toolchain (Swift, Xcode, macOS runners); CI does not check it (`CI_REQUIREMENTS.md#runner-operating-systems`) | Unverified code is not delivered code | It is the only native shell |
| JVM model checkers (Alloy, Apalache via Quint) | Java, two downloaded solvers, 39 TLA files, nightly shards only | Quint can replay traces without a solver | Symbolic checking finds what replay cannot |
| `@libs/infra-shared-ts` OpenTofu plus Rego policy | A language (HCL) and three tools (`opentofu`, `conftest`, `tflint`) | The environment is one Worker and one database | Infrastructure as code is a hard rule |
| `node-sql-parser` (89 MB) | Largest runtime dependency of the sync engine | Write sets could come from a small SQL tokenizer | It derives write sets and topics from SQL, as the rule requires |
| `jscpd` and `knip` | 94 MB of native binaries (`jscpd`) for two nightly reports no gate reads | Delete both | Findings feed the redundancy review |

## Not changed, with reasons

- Turborepo as the only task runner, the Biome plus oxlint pair (Solid rules exist only in
  oxlint), `tsc` 7 for type checks: already the fastest option available.
- Test architecture: in-process, virtual time, Quint models and the `games-harness` shards
  (`verify-task-costs.json`: 18,079 task-seconds in 1,416 tasks cold, of which a pull request
  runs only the affected misses). Sharding is already balanced by measured cost.
