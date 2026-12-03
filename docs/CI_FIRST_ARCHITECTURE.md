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

A clean `bun install` went from 1,730 MB and 726 packages to 1,305 MB and 710:

- `@pkgs/ui-quality-check-server-ts` and `-shared-ts` removed. No workspace package,
  workflow or Turbo task consumed them (the README already listed them as outside every
  workflow). They installed 290 MB of `onnxruntime-node`, needed a Python toolchain to export
  their model, carried 10 pinned regressions and a 351 MB model, and drew Dependabot pull
  requests that each ran Verify PR.
- `@antithesishq/bombadil` (42 MB) was declared at the root and imported nowhere.
- `jscpd` (94 MB with its two native binaries) and its `deps:duplicates` / `deps:complexity`
  tasks removed. They ran in the Nightly coverage group, wrote reports no gate reads, and cost
  Nightly time. `knip` stays: it is JavaScript only and its unused-code report is cheap.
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
the explicit approval. The one-tool-per-responsibility rule and its measurements are in
[`TOOLCHAIN.md`](TOOLCHAIN.md); this gate covers languages, services and package weight. The existing `language-boundaries`, `package-names`,
`cache-hygiene` and `deps:cycles` gates cover package boundaries, hubs and cycles.

## Decisions

Made against the goal of the smallest, fastest-to-verify system that keeps the product intact.

| Question | Decision | Why |
| --- | --- | --- |
| Swift client and `clock-shared-swift` | Keep | 190 lines in nine files. Hosted CI never installs Swift (`MISE_DISABLE_TOOLS`) or runs it, so it adds nothing to any budget; deleting it would remove the iOS shell and 54 files of native machinery for no CI gain |
| JVM model checkers (Alloy, Apalache) | Keep | Only the Nightly shards that select a model task install Java (`verify-full.yml`); Verify PR and Release never do. They check correctness nothing else checks |
| OpenTofu, Rego, tflint | Keep | Infrastructure as code is a hard rule; they run in the Infra workflow and a few repository gates |
| `node-sql-parser` (89 MB) | Keep | It derives write sets and wake topics from SQL, as the sync rule requires; replacing it is a rewrite of that rule, not a simplification. Its weight is capped by the footprint gate |
| `jscpd` | Remove (done) | See above |
| `knip` | Keep | Cheap, JavaScript only |
| `ffmpeg-static` (76 MB) | Keep, listed | Encodes the evidence video of the app-opening measurement; its only user is `apps/product-ts` |
| `game-ui` and `space-ui` as hubs | Accept | Every game client uses the frame; the space templates have one dependent that already reruns 48 packages |
| Footprint gate in Verify PR | Done | `ci:technology-footprint` is in `PR_TASKS` (cached, under a second) |
| `ONNXRUNTIME_NODE_INSTALL` in setup | Removed | Its package is gone |
| Shallow checkout (`fetch-depth: 0`, 7–12 s) | Not changed | The affected-task selection and the changed-file checks use `PR_BASE...PR_HEAD`, which needs the merge base; a shallow fetch can pick a wrong base when a branch is not current with `main`. Measure on a hosted run before trading correctness for seconds |
| Skipping heavy installs in Verify PR | Not applicable | After the removals no package over 20 MB is a root-only or leaf-only dependency that `bun install --filter` could skip |
| Release and Health ceilings | Left to the CI workstream | `ci-duration.ts` and `CI_REQUIREMENTS.md` still allow Release 600 s and Health 2,400 s |

## Not changed, with reasons

- Turborepo as the only task runner, the Biome plus oxlint pair (Solid rules exist only in
  oxlint), `tsc` 7 for type checks: already the fastest option available.
- Test architecture: in-process, virtual time, Quint models and the `games-harness` shards
  (`verify-task-costs.json`: 18,079 task-seconds in 1,416 tasks cold, of which a pull request
  runs only the affected misses). Sharding is already balanced by measured cost.

## Verification

The Storybook, visual, browser and full-gate suites run hosted only. The branch's pull request
runs Verify PR; the Storybook and gate groups of Verify Nightly are dispatched on the same
revision (`gh workflow run verify-nightly.yml --ref <branch> -f group=<group>`). Wall-clock
comparison needs hosted runs of the same edit before and after, so it is read from those runs
rather than estimated: compare a Verify PR run that edits one game-board file with the 96 s
median recorded above for edits to the design system.
