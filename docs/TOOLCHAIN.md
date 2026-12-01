# Toolchain

One canonical tool per responsibility, chosen on measurements of this
repository, and enforced by `lint` so an agent cannot quietly bring a slower or
duplicate tool back. Speed is a requirement: many agents share one machine and
one CI budget ([CI budgets](CI_BUDGETS.md)).

## Canonical tools

| Responsibility | Tool | Pin | Notes |
| --- | --- | --- | --- |
| Runtime, scripts, package manager, test runner, script bundler | Bun | `mise.toml`, `packageManager` | `bun install` links from a shared store (about 55 ms for 700 packages with a warm store), `bun test` runs in-process, `Bun.build` bundles scripts and workers |
| Task orchestration and build cache | Turborepo | catalog `turbo` | Only task runner ([task-runner-policy.ts](../libs/tools-harness-ts/scripts/task-runner-policy.ts)) |
| Type checking | TypeScript 7 native compiler (`@typescript/native`, `tsc`) | catalog | Several times faster and lighter than the JavaScript compiler |
| TypeScript compiler API | `typescript` 6 | catalog | Only the scripts that parse source import it |
| Formatting and structural size limits | Biome | catalog, `biome.json` `$schema` | Also the repo-wide lint plugins (`biome-plugins/*.grit`) |
| Type-aware lint of Solid code | oxlint with oxlint-tsgolint | catalog | Scope in `port/solid-scope.json` |
| Application bundling, dev server | Vite 8 (Rolldown) | catalog | Apps and Storybook only |
| Property-based testing | fast-check through `@pkgs/property-shared-ts` | catalog | |
| Browser verification | Playwright | catalog | Hosted only |
| Structural search of non-TypeScript files | ast-grep | `mise.toml` | Comment scan of `.tf`, `.swift`, `.sh`, `.html`, `.c` |
| Dependency and dead code analysis | knip | `package.json` | |
| Duplicate code | jscpd | `package.json` | |
| Version consistency | syncpack | catalog | |
| Internationalization catalogs | Lingui | catalog | Babel macro transform |
| Workflow lint and security | actionlint, zizmor | `mise.toml` | |

`mise.toml` lists every installed tool with its single responsibility in
[toolchain-policy.ts](../libs/tools-harness-ts/scripts/toolchain-policy.ts)
(`APPROVED_MISE_TOOLS`); a tool that is not listed there fails the root lint.

## Justified exceptions

| Tool | Why it stays |
| --- | --- |
| Node | Wrangler, Storybook and Lingui require it. Bun runs everything else. |
| Babel | The Solid compiler and Lingui macros are Babel plugins. It is confined to the Solid test transform (`pkgs/bun-test-solid-client-ts`), the Vite plugins and `lingui extract`. |
| esbuild | Wrangler and Storybook depend on it. No workspace package declares it; the root override only pins it. |
| `typescript` 6 beside the native compiler | The native compiler has no stable JavaScript API; source-parsing scripts import it. |
| Python | Only `pr-load-report.py` (a manual hosted-load tool behind `mise-tasks/pr-load`) and the machine-learning model export under `pkgs/ui-quality-check-server-ts/scripts` remain. Both are outside every gate. |
| Java | Apalache and Alloy model checkers run on the JVM. |

## What is enforced

[toolchain-policy.ts](../libs/tools-harness-ts/scripts/toolchain-policy.ts) runs
in every package's `lint` and in the root lint, with no extra task or process.

- No competing dependency: Prettier, ESLint, Jest, Vitest, Mocha, ts-node, tsx,
  Webpack, Rollup, tsup, esbuild, rimraf, cross-env, dotenv, concurrently, Husky,
  Nx, Lerna, Puppeteer, Cypress, jsdom, Execa, zx, axios, glob and the like.
- No competing file: foreign lockfiles, `.npmrc`, `.nvmrc`, Prettier, ESLint,
  Jest, Vitest, Webpack, Rollup, Nx, Lerna and Husky configuration, Makefiles.
- No `npx`, `npm`, `pnpm`, `yarn`, `corepack`, `ts-node`, `tsx`, `nodemon` or
  `python` in a package script, workflow, mise task or workspace script, and no
  source that spawns a package manager.
- Every `tc` is the canonical `tsc --noEmit --incremental …` and the package
  declares `@typescript/native`, so `tsc` is the native compiler. Without it the
  package resolves the JavaScript compiler.
- A root dependency whose version is in the catalog is declared `catalog:`.
- One pin per tool: `packageManager` equals the Bun in `mise.toml`, `@types/bun`
  is that Bun's line, the Biome and Turborepo `$schema` versions are not newer
  than the catalog, `engines.node` is not newer than `mise.toml`.

## Measuring

`bun run toolchain:bench [case…] [--iterations N] [--parallel N] [--json FILE] [--check]`
runs the canonical commands from
[toolchain-bench-cases.ts](../libs/tools-harness-ts/scripts/toolchain-bench-cases.ts)
and reports the median wall time, CPU time of the whole process tree, peak
process-tree resident memory (sampled every 50 ms from `/proc`, so a floor) and
the processes seen. `--parallel N` starts N copies at once and reports
throughput per minute, which is what matters when many agents work together.
`--check` compares each case with
[toolchain-budgets.json](../libs/tools-harness-ts/toolchain-budgets.json) and
fails when a budget is exceeded. Budgets are ceilings several times the
measured value: they catch a structural regression (a swapped compiler, a
doubled lint) rather than noise. Linux only.

Raise a budget or an exception only with the measurement that justifies it.

## Evidence

Measured on this repository with other agents running (load average 5–100), so
absolute times are noisy; process-tree CPU time and resident memory are stable
and the ratios are the result.

| Change | Before | After |
| --- | --- | --- |
| `tc` of `@libs/tools-harness-ts`, cold: TypeScript 6 (JavaScript) to TypeScript 7 (native). Three packages ran the JavaScript compiler and two relied on the root's | 3.73 s wall, 7.07 s CPU, 814 MB | 0.49 s wall, 2.08 s CPU, 575 MB |
| the same, warm (incremental) | 1.47 s wall, 3.04 s CPU, 658 MB | 0.29 s wall, 1.19 s CPU, 365 MB |
| Bundling the three SQLite web workers: esbuild to `Bun.build` | 23 ms and a separate esbuild process | 11 ms in process |
| Comment scan of non-TypeScript files in the PR gate: Python, plus a `mise` lookup that can download ast-grep, to the TypeScript source-comment check | a second interpreter and a possible download inside the gate | identical reports on 200 real files with 82 injected comments (74 reported by both versions), no extra process |
| Health duration report: Python to TypeScript (`ci-duration.ts`) | second interpreter in the job | one runtime |
| Dead configuration removed: `@antithesishq/bombadil` (never referenced), `jiti` (Lingui brings its own), five unused catalog entries, the `esbuild` catalog entry, `.nvmrc` (it said Node 22, `mise.toml` pins 26) | present | removed |
| `bunx biome` against `node_modules/.bin/biome` | 22 ms against 20 ms | unchanged: not worth a change |

Current cost of the canonical commands (`bun run toolchain:bench`, median of 3,
16 available CPUs, contended):

| Case | Wall | CPU | Peak memory | Processes |
| --- | --- | --- | --- | --- |
| `bun install --frozen-lockfile` | 55 ms | 70 ms | 18 MB | 1 |
| `tc` small package, cold | 111 ms | 340 ms | 87 MB | 1 |
| `tc` `@libs/tools-harness-ts`, cold / warm | 513 / 282 ms | 2.6 / 1.5 s | 531 / 351 MB | 1 |
| `tc` `@apps/product-ts`, cold | 3.4 s | 18.5 s | 2.6 GB | 1 |
| package lint, small / `@libs/tools-harness-ts` | 0.46 / 14.1 s | 1.0 / 87 s | 377 MB / 1.0 GB | 5 |
| root lint | 17.8 s | 167 s | 938 MB | 17 |
| `biome format .` (whole repository) | 36 s | 192 s | 664 MB | 2 |
| knip | 8.7 s | 14 s | 935 MB | 1 |
| jscpd | 1.0 s | 1.7 s | 1.0 GB | 2 |
| syncpack, sort-package-json | 0.11 s each | 0.1 s | 52–72 MB | 1–2 |

## Remaining bottlenecks

- **Native compiler threads.** The native compiler starts four checkers per
  project. On `@apps/product-ts`, cold: one checker 4.6 s wall, 9.2 s CPU,
  1.95 GB; two checkers 3.8 s, 12.4 s, 2.3 GB; four (default) 3.5 s, 15.7 s,
  2.8 GB. Turborepo already runs many `tc` tasks at once, so `--checkers 1`
  (also accepted as the `checkers` compiler option) saves 42 % of the CPU and
  29 % of the memory of the largest check for a third more solo wall time.
  Applying it edits every package's `tc` script or `tsconfig.base.json`, which
  is a global cache input: it needs its own pull request, sized against the PR
  budget. A concurrent run to confirm the aggregate gain was not completed
  because it saturated the shared machine.
- **Biome lint.** Package lint of `@libs/tools-harness-ts` and the root lint
  cost 87 and 167 CPU seconds: Biome indexes the dependency closure and runs 72
  Grit plugins over every file. Scoping each plugin to the paths it governs
  (per-override `plugins`) is the next step; it needs a per-plugin profile on an
  idle machine.
- **Python.** `pr-load-report.py` is the one remaining script outside the
  machine-learning export.

## Not evaluated

Oxfmt, a second type-aware linter, ast-grep as a lint engine and Rolldown used
directly were not benchmarked. Biome formats and lints with one parse and owns
the repository's Grit rules, so a second formatter would add a parse without
removing a tool.
