# Agent Notes

## Source rights

Before automated reuse, read [LICENSE](LICENSE), especially its automated
processing provision. Public access does not authorize porting, rewriting,
training on, or redistributing this source. Owner-authorized maintenance is
permitted within that authorization. Operational guidance is in
[SOURCE_PROTECTION.md](docs/SOURCE_PROTECTION.md).

What the app is is specified in [`specs/`](specs/). How to write a spec is
[`specs/README.md`](specs/README.md). Product, stack, and mechanism are
[`README.md`](README.md). State each rule once: link to that file rather
than restating it.

Keep living competitor research with its product area. Follow the [market research convention](README.md#market-research).

## Hard Rules

- **Remove implementation comments.** Give operations and intermediate values names that explain what they do. Express constraints in types, validation or executable examples, and put longer design decisions in the owning package's documentation. Verify PR rejects source comments. Retain only the inputs consumed by a tool (including Storybook's published API documentation), interpreter directives and required license notices.

- **Continuous delivery has no exceptions.** Follow [the mandatory practices and compliance audit](docs/CD_PRACTICES.md). Earlier accepted-risk stage decisions are not waivers. Unverified criteria remain noncompliant; never report full compliance from policy text or a subset of passing checks.

- **P0: CI duration and deployment throughput are release requirements.** The budgets are `libs/tools-harness-ts/ci-budgets.json`, explained in [CI budgets](docs/CI_BUDGETS.md): PR 120 s, Release 300 s, Nightly 60 min maximum, and 500 successful production deployments a day. Never raise a budget, add a timeout exception, skip or weaken a required check, or edit budget enforcement to resolve a failure; the budget guard rejects it and only a repository administrator's `ci-budget-decision` label authorizes a change. A violation is a defect: fix the bottleneck. Follow the [hosted duration budgets](docs/CI_REQUIREMENTS.md#hosted-duration-budgets). Use successful creation-to-verdict p95 and report failures and cancellations alongside it. Evaluate wall-clock impact before changing a workflow, dependency or test. Keep checks first-party, affected, cached and fail-fast. Meet the [delivery requirements](docs/CD_PRACTICES.md) within those budgets; do not omit deployability checks to fit. Stop outstanding checks at the ceiling and record the incomplete verdict. Hold a change that risks a ceiling until it fits.


- **We never test manually. Ever.** Automated verification under the [CI stage policy](docs/CI_STAGE_POLICY.md) is the release decision; nothing is verified by hand — no click-through, no QA pass, no "tested locally". Running the app is for building and debugging, never evidence; if you want to look at it to know a change works, write the missing verification, and if no verification can reach the behavior, change the product until one can. Exploratory tests are property- or model-based (`assertProperty` from `@pkgs/property-shared-ts` only; `fc.commands` models; `@pkgs/harness-root-shared-ts` systems; Quint models for product subs — no product random walks). Every bug found gets its literal failing input pinned as an example test marked `// regression: <bug-id>` plus its own file `libs/tools-harness-ts/goal/known-bugs/<bug-id>.json` (`summary`, `regressionTest`). No skipped / `.only` / `.todo` / `.if` / `.failing` tests, no `--pass-with-no-tests`, no retries. Tests run in-process on virtual time and are fast. Policy: [`README.md`](README.md#correctness-machinery).

- **Specs are for business readers.** Every line in `specs/` is understood by a non-technical business person (A0 in [`specs/README.md`](specs/README.md)); every behavior test is a spec; each framework package tests through one kitchen-sink example app. Spec text changes only in `spec:` commits; implementers treat it as read-only. What the app should be lives only in `specs/`, with no discrete versions of the app; [`README.md`](README.md) is the implementation briefing and never a second product definition. Step catalogs (`<package>/STEPS_CATALOG.md`, index `docs/STEPS_CATALOG.md`) are generated and gitignored: `bun install` writes them and `bun run spec:catalog` refreshes them. Write specs with [`spec-upsert`](.agents/skills/spec-upsert/SKILL.md), bind them with [`spec-implement`](.agents/skills/spec-implement/SKILL.md), audit them with [`spec-audit`](.agents/skills/spec-audit/SKILL.md).

- **A person recovers without support.** There is no support team. A person-facing change meets the definition of done in [`docs/SELF_SERVICE_READINESS.md`](docs/SELF_SERVICE_READINESS.md) (distinct loading / empty / failure states, work preserved, a next action on every error, safe retries, observable failures) and updates its readiness-matrix row in the same change. Product copy never sends a person to support. CI: `@libs/tools-harness-ts#ci:goals`.

- **Never leave deprecated code.** No `@deprecated` markers, deprecated aliases, shim re-exports, or "kept for migration" optional fields. Delete the old API and update every call site in the same change.

- **Notifications are hints, never the only carrier of an obligation.** Follow [notification independence](docs/NOTIFICATION_INDEPENDENCE.md) and add or update its row when a workflow changes.

- **Access is decided only by `@libs/permissions`.** Sub gates, usage limits, upsells and "sign in to…" prompts all come from a permission decision: `useCan` / `useDecision` / `usePermissions` on the client, `requireInMutation` / `decideInMutation` in mutation bodies, `requirePermission` in server routes. What a denial unlocks is policy config (`unlockRefs`), rendered by `DenialSurface` or run by `useUnlock` — never a sub's own branch. No product code outside auth, billing and permissions reads `isAnon` / `isSignedIn`, imports `@libs/auth/public/access-facts`, queries `is_anon` / `billing_subscriptions`, or names a role or plan (`@libs/permissions/root/access-model` is for tests and the policy root only). The shell chrome shows identity, never a tier. Account-only actions deny anonymous subjects through a policy restriction (`reason: 'requires_account'`). CI: `import-access-facts.grit`, `import-access-model.grit`, `no-access-state-vocabulary.grit`, `no-tier-vocabulary*.grit`.

- **All nondeterministic I/O is injected, and every read of the world is declared.** Product runtime (`apps/*`, `libs/*`, `pkgs/*`, scripts included) takes time, timers, randomness, ids, HTTP, files, environment, device and locale as explicit values or injected ports (`Clock` / `Timers` from `@pkgs/clock`, `@pkgs/http-client`, `createId` / `random` from `@pkgs/uuid`, `@pkgs/object-store`), wired at composition roots (`createClient(env)` / `createServer(env)` / `createRoomServer(env)` / `createHarness`) or via Solid context (`useClock` / `useTimers` / `useHttpClient` / `useCreateId`) — never a silent wall fallback, never an `Io` bag, never `resolveNow` / `resolveTimers` / `resolveCreateId` / `resolveRandom` / `resolveClock`, `cryptoCreateId` or `mathRandom`. A file that must read the world is an entry point and says exactly what it reads on its first lines: `// @io-wall-ok clock timers` (capabilities in [`docs/DETERMINISM.md`](docs/DETERMINISM.md)); `lint` fails an undeclared read (aliased or not), a stale declaration, a wall read in a test (only `*.contract.test.ts` may), an isomorphic package that is not listed under `"wallModules"` in its package.json with a reason, a core file that imports a wall module, an id / date / random dependency, and SQL that mints time, ids or randomness (`now()`, `gen_random_uuid()`, `DEFAULT`, serials, triggers). Never widen a declaration to silence a message: pass the value down. `Session` / Runtime are harness-only (`@libs/harness-ts`, `@apps/product-ts`, `-harness` packages, tests). Scenario authoring lives only in `@pkgs/harness-root-shared-ts` (`defineSystem` / `defineAction` / `defineProperty`, run by `system.run` / `system.explore` / `system.replay`; no package-local world openers or DSLs; guide: [`pkgs/harness-root-shared-ts/README.md`](pkgs/harness-root-shared-ts/README.md)). Gotchas (floats, key order, locale, `hash(state)`, LWW) and what is proven versus tested: [`docs/DETERMINISM.md`](docs/DETERMINISM.md), [`README.md`](README.md#correctness-machinery).

- **One naming convention.** Markdown docs are `SCREAMING_SNAKE_CASE.md`; every other file and directory is `lower-kebab-case` with a lowercase extension chain. The repo briefing is `README.md`. A package may keep its own `README.md` and `<pkg>/docs/`. `docs/` at the repo root holds the generated (gitignored) step-catalog index. Tool-mandated names are the only exemptions, listed in `NAMING_EXEMPT` (`libs/tools-harness-ts/naming/naming-rules.ts`). Verify: `bun run lint:naming`; fix: `bun run naming:fix` (dry run) then `--write`, which also rewrites every reference.

- **Every package declares its language.** `package.json` carries `"language"` (`typescript`, `swift`, or `neutral` for specs, schemas and data) beside `category`, and native packages declare `"platforms"`. Every package's name ends in its runtime suffix, then its language suffix (`@pkgs/clock-shared-swift`, `@libs/<slice>-client-ts`); apps omit the runtime suffix and neutral packages both. There are no exemptions. Implementations in different languages meet only through neutral packages, and native manifests (`Package.swift`, the Xcode project) name exactly the workspace dependencies `package.json` does. Native tools build; Turborepo runs them through the thin wrappers in `libs/tools-harness-ts/scripts/` (`swift-task.ts`, `xcode-task.ts`). Toolchains are pinned in `mise.toml`, and an Apple build that did not happen is never a pass. Guide: [`docs/POLYGLOT.md`](docs/POLYGLOT.md). CI: `@libs/tools-harness-ts#ci:package-names` (names, one pass over every manifest) and `language-boundaries.ts` in every package's `lint` (dependencies, native manifests).

- **Keep the technology footprint small.** TypeScript on Bun is the one language and runtime; Swift is the one native exception. A new source language, package manager, container file, `mise.toml` tool, infrastructure provider, Worker binding, database client or installed package over 20 MB needs a reasoned entry in [`libs/tools-harness-ts/technology-footprint.json`](libs/tools-harness-ts/technology-footprint.json); `bun run ci:technology-footprint` fails without one. Measurements and the tradeoffs left for a person to decide: [`docs/CI_FIRST_ARCHITECTURE.md`](docs/CI_FIRST_ARCHITECTURE.md).

- **Own every long-lived command.** Use the launch and cleanup entry points in [`README.md`](README.md#laptop). Never start an unmanaged background server, watcher, compiler, database, browser, simulator, or media worker.

- **Heavy suites run hosted, not on the workstation.** Many agents share one machine with limited memory and disk. Browser, visual, Storybook, recording and performance suites run as hosted [Verify Nightly diagnostics](README.md#correctness-machinery) (`gh workflow run verify-nightly.yml --ref <branch> -f group=<group>`) or on the pull request's checks, never locally. Locally, run only typecheck, lint, unit and contract tests, and `bun verify` through its single admission slot. Write logs, evidence and downloaded artifacts under the worktree's `.cache/`, never `/tmp`, and delete them once they are delivered.

- **Turborepo is the only task runner.** Every root script is `turbo run <tasks>` (its own body is the root task `task:<command>`), an alias of one, or a task body declared in `turbo.json`. No script runs another script (`bun run <script>`, `--filter`, `--cwd`, `pre`/`post` hooks) or backgrounds a process (`&`): order is `dependsOn`, side by side is `with`. Every task is `cache: false` or declares `inputs` and `outputs`. `lint` fails on anything else; the rule and its few named exceptions are [`libs/tools-harness-ts/scripts/task-runner-policy.ts`](libs/tools-harness-ts/scripts/task-runner-policy.ts).

- **One canonical tool per responsibility; speed is a requirement.** The retained toolchain, the evidence behind it and the few justified exceptions are [`docs/TOOLCHAIN.md`](docs/TOOLCHAIN.md). Package `lint` and the root lint reject a competing dependency, lockfile, config file or spawned executable (`npx`, `npm`, `python`, `esbuild`, Prettier, ESLint, Jest, Vitest, …), a `tc` that does not run the native TypeScript compiler, and toolchain pins that disagree (`libs/tools-harness-ts/scripts/toolchain-policy.ts`). Adding a tool means adding its responsibility to that policy and its evidence to the document. `bun run toolchain:bench` measures wall time, CPU time and process-tree memory against `libs/tools-harness-ts/toolchain-budgets.json`.

- **Keep the Turbo cache effective.** An edit should rerun as few `lint`, `tc` and `test` tasks as it must. `@libs/tools-harness-ts#ci:cache-hygiene` (`bun run ci:cache-hygiene`) fails on a new hub package (one whose edits rerun 50 or more packages), a hub that grows, a hub that bundles files few packages use, a `$TURBO_ROOT$` glob over every package in a task's inputs, a new global dependency, import aliases in `tsconfig.base.json`, and derived files out of date. Every failure says what to do. After editing `biome.json`, a package's imports or its dependencies, run `bun run cache:sync`; `bun run cache:explain <package>` shows why a package is costly. Thresholds, exceptions and the reasoning: [`docs/CI_REQUIREMENTS.md`](docs/CI_REQUIREMENTS.md#cache-friendly-structure).

- **Agents use git and pull requests freely.** Agents may create branches and worktrees (`git worktree add`, `git switch -c`, a harness's worktree-isolated subagents), push their branches, and open, label, comment on and update pull requests, so one change is one reviewable PR. Agents sharing one worktree split work by files and commit only their own paths (`git commit -- <paths>`, never `git add -A` over another agent's edits). Never rewrite history someone else pushed: no force-push to a branch you did not create, and never to `main`. After a PR merges, follow the safe cleanup policy in [`README.md`](README.md#git-hygiene). Push only branches that carry a PR: screenshots and other evidence go in PR comments with `gh pr comment --attach`, never on a branch of their own. Health maintenance archives and deletes any unmerged branch with no open PR and no commit for 3 days.

- **Concurrent worktrees never share a hot file.** Many agents work at once, so nothing they routinely add to is one shared file. A register is a directory with one file per entry (`libs/tools-harness-ts/goal/known-bugs/<bug-id>.json`); a list of local modules is discovered from the filesystem (`tests/<kind>/index.ts` loads every `*.steps.ts` / `*.binding.ts`); output derived from sources (step catalogs, the Lingui catalog `messages.po` and its compiled `messages.ts`) is gitignored and written by `bun install` (`postinstall` → `bun run generate`), never committed; numbers measured from the workspace (the CI load in `docs/CI_REQUIREMENTS.md`) are printed by their script, not pasted into a document. A derived file that has to stay committed (`bun.lock`, the Biome scope slices) gets a rule in `libs/tools-harness-ts/scripts/generated-conflicts.ts`, so `bun run git-sync` rebuilds it on a merge conflict instead of anyone merging it by hand.


- **No git hooks.** Do not add a `pre-commit`, `pre-push`, `core.hooksPath`, Husky, or any other git hook. Every change to `main` requires a pull request under the [git hygiene policy](README.md#git-hygiene). The [delivery requirements](docs/CD_PRACTICES.md) govern verification before production.

- **Pull requests merge themselves when CI is green.** There is no human review; Verify PR is the merge gate and the release gate. [CI stage policy](docs/CI_STAGE_POLICY.md) assigns the remaining checks to Nightly. The contract:
  - Branch from fresh `origin/main`. One task is one small PR; never bundle unrelated changes.
  - Open it ready for review (never `--draft`), then immediately `gh pr merge --auto --squash`. GitHub merges it once every required check passes and every review conversation is resolved.
  - The PR title is the squash commit's subject (Conventional Commits); the body is its message. Write both for a future reader of `git log`.
  - Resolve every review conversation by fixing the code or replying with the reason; never dismiss one.
  - Never push to `main`, never force-push a branch with an open PR, never `--admin`, never merge a red or pending PR by hand.
  - Merge `main` into the PR to satisfy current-main verification, resolve a conflict, or pick up a required change. Auto-merge does not update the branch. The agent that owns the PR refreshes stale verification, resolves conflicts, and repairs failing checks.
  - Apply merge holds according to [Git hygiene](README.md#merge-holds). Routine workflow edits follow the same auto-merge path as product code.

- **Never patch dependencies.** No `bun patch`, `patch-package`, `pnpm patch`, `patches/` directory, or `patchedDependencies` / `resolutions` field. Work around a third-party bug in our code or accept it.

- **Infrastructure is code, zero-ops, and web scale; environments are cattle, data is never lost by accident.** Every deployed resource is declared in `libs/infra-shared-ts/tofu` (env-agnostic modules and stacks; per-environment values only in `libs/infra-shared-ts/tofu/envs/<env>.tfvars.json`), so any environment rebuilds from its env file alone. Never create, change or delete infrastructure from TypeScript, a script or a console (`no-infra-outside-tofu.grit`); OpenTofu applies only in the Infra workflow (`infra.yml`). `libs/infra-shared-ts/policy/stateful.rego` allow-lists the only types an ordinary apply may delete (add one only if losing it loses no data); retire a stateful resource with `removed { lifecycle { destroy = false } }`. No workflow or script tears an environment down; production and the global stateful resources (`prevent_destroy`) can never be destroyed. Resources and why: [`README.md`](README.md#infrastructure).

- **Native quality is the default, and `lint` holds it.** Feature code declares screens, buttons, lists and navigation; it never recognizes gestures, reads the viewport, touches history, vibrates, sniffs the platform or attaches global listeners. Those belong to `@pkgs/ui-root-client-ts` and `@pkgs/device-client-ts`. Where each concern lives, the rules `lint` applies and the bundle budgets: [`docs/NATIVE_QUALITY.md`](docs/NATIVE_QUALITY.md). A new exception is an entry with a reason in `libs/tools-harness-ts/scripts/platform-exceptions.ts`, never a suppression.

- **No technical debt. Ever.** A change is finished when the code is in its final form: no `TODO` / `FIXME` / `HACK` markers, no ledger, baseline, allowlist, pinned count or "grandfathered" entry of known violations, no shim kept for a later migration, no "for now" path beside the real one, no second way of doing what the engine, a harness or a lint already does. When a rule is violated, fix the code or delete it in the same change; never register the violation, raise a limit or add an exception so a gate passes. The only exceptions are structural and categorical, not temporary: an infrastructure category (`data-transport-owners.ts`) is a kind of file that legitimately owns a transport, not a debt list. `libs/tools-harness-ts/scripts/banned-words.ts` fails every package's `lint` on debt vocabulary, and the cache-hygiene baseline in `libs/tools-harness-ts/cache-hygiene.json` may only lose packages, never gain one. Work you cannot finish in a change is not started in it.
- **Power of 10 is enforced by `lint`, not by this file.** Simple control flow, bounded iteration, small functions, explicit failure handling and a closed set of language features are checked in every package by `libs/tools-harness-ts/scripts/p10-*.ts`: rule ids, limits, exceptions, burn-down debt and remaining gaps are in [`docs/POWER_OF_10.md`](docs/POWER_OF_10.md). There is no inline suppression; a diagnostic names its rule and remedy.

- **Never disable structural size limits.** The Tiger-Style caps in [`biome.json`](biome.json) (`noExcessiveLinesPerFile`, `noExcessiveLinesPerFunction`, `useMaxParams`, `noExcessiveNestedCallbacks`, `noExcessiveCognitiveComplexity`, `noExcessiveClassesPerFile`) are load-bearing: no new `'off'` overrides, no `biome-ignore` for them. Refactor instead — extract components, hooks or pure helpers.

- **Local SQLite + `defineQuery` / mutations for client reads and writes.** UI reads local SQLite via `createQuery`; status and paint gate come from `useSyncEngine()` (`status`, `paintReady`). `createQuery(sql)` is read with `isLoading`; `createQuery(definition, params)` returns a discriminated `QueryState` (`reading` / `not_downloaded` / `denied` / `available` with `freshness` and `sync`). Statistics, aggregates and leaderboards are result queries (`defineQuery({ result })` plus a server-only `implementQuery` runner): the server computes them, the engine persists and refreshes them, and a component never fetches, caches or invalidates one. A reader reports loading, never an empty or default value, until the local database has answered, so nothing flashes on reload (`libs/tools-harness-ts/scripts/unsettled-queries.ts`, run by every package's `lint`); writes go through `useMutationClient()` / `mutate()`. The server mounts one `createSyncApp`. Hydration is event-driven `POST /api/query` (batch `{ queries }` → `{ responses }`) on connect plus pubsub pushes — never polling; mutations drain through `POST /api/mutations`. A feature never builds a request, calls `fetch`, imports `useHttpClient` or a provider SDK, or adds a REST or RPC route: every backend read is a query and every change a mutation ([`docs/DATA_ACCESS.md`](docs/DATA_ACCESS.md)). Binary payloads are blobs: `engine.blobs.put` returns a `BlobRef` that a mutation carries, and the engine uploads it. The only files that keep a network client are infrastructure (engine transport, auth bootstrap, provider ingress, audio streams, the Room boundary, telemetry, connectivity probes) and package clients that only call an injected `HttpClient` (`INJECTED_CLIENT`); each is a categorized entry in `libs/tools-harness-ts/scripts/data-transport-owners.ts`, and `lint` fails any other file and any entry that no longer needs one (`data-boundaries.ts`). There is no category for feature data. Sync wire is protocol v4 (`x-sync-protocol: 4`); older clients get `upgrade_required` without a local DB wipe. Write sets and wake topics derive from SQL AST capture + `defineTopicMap`, never hand-declared lists; a result query's source tables derive from its SQL and a declared `sources` only adds to them. `@pkgs/sync-engine` has five entrypoints: `client`, `server`, `shared`, `harness`, `solid` (hook-only `useMutationClient` may import `@pkgs/sync-engine/solid/mutation-client` so lazy routes skip `node-sql-parser`).

- **Writes are mutations.** Client code calls `mutate()`; each mutation (`defineMutation` from `@pkgs/sync-engine/shared`) applies its domain SQL in the local transaction and queues an idempotent record for upload. The server replays mutations in one Postgres transaction as the authenticated actor and records permanent `MutationError` / validation failures as write rejections; server-initiated inbox actions invoke the same definitions. No second rules engine or raw CRUD upload. Code writing domain tables outside mutation replay must call `notifyChannels`. Each `defineMutation` / `defineQuery` lives in its use case's `shared/` ([package layout](#package-layout)); no god-hooks re-exporting every mutation (`useSpaceActions`).

- **Domain rows are soft-delete only.** Removal sets managed `deleted_at`, never `DELETE FROM` a domain table (mutation `tx` rejects it: `NO_HARD_DELETE`). `defineQuery` snapshots include tombstones; UI reads filter `deleted_at IS NULL`. Merge upserts snapshot rows verbatim and rebases pending `sync_engine_mutations` on top — no absence GC. Unsubscribe / denied only clears `sync_engine_scope_meta`. Framework tables (`sync_engine_*`) may hard-delete.

- **Screens compose `@pkgs/ui`; only the design system styles.** Product packages (`libs/*-client`, `apps/product-client-ts`, `apps/product-ts`, the feedback and harness-console clients) write no DOM elements and no `class` / `style`: layout is `Stack*` / `Grid` / `Layer` props, text is `P` / `Text` / `H1`–`H6`, paint is `Surface` or a component variant. Inside `@pkgs/ui-root-client-ts` (and component packages such as the chess board) style with Solid builtins: `class` / `classList` for token utilities, `style` only for dynamic values classes cannot express. Component props are closed (token names and keywords): no `class` / `style` / `contentClass` escape hatch, no `sx` / `frameSx` / `fieldSx`, no class-merge helpers (`joinClass` / `cn` / `clsx` / `twMerge` / `cva`). CI: `design-vocabulary.ts` + `design-composition.ts` (every UI package's `lint`), `no-inline-style-prop.grit`.
- **Say what a thing is, never what it looks like.** A screen picks names: `Surface kind="panel"`, `Pressable shape="card"`, `Avatar size="md"`, `<SearchIcon size="sm" tone="secondary" />`, `Spinner size="sm"`, `IconButton size="lg"`. It never writes a pixel dimension, color, radius, border, shadow, gradient, font face or fill `tone`; the types refuse the numbers and `design-composition.ts` refuses the rest. Outside the design system a raw color, font face or shadow fails `design-boundary.test.ts` in any package, unless the file is a named standalone surface in `STANDALONE_SURFACES` with its reason. The look is one theme (`--ui-finish-*`, `--ui-elev-*`, `--ui-drop-*`, `--ui-motion-*`, `--ui-lighting-*`); `theme-substitution.test.tsx` and every Storybook story run under a flat theme to prove nothing depends on it.

- **Three-layer DI.** Only `SqlClient` and the injected ports are long-lived. Use-case classes take `(db, ports)` and open transactions for writes (reads pass `db` as `SqlTx`). Repositories / services / publishers / handlers take `SqlTx` (`Pick` of `query` / `run`) plus ports and are constructed on demand inside the use case. Factory functions `(tx, ports) => …` are the wiring escape hatch; no `*Container` or registry classes (`no-di-container.grit`). `defineMutation` / `defineQuery` handlers and Solid hooks stay as they are.

- **Test layout.** Package tests live in `tests/` (sibling of `src/`); colocate `module.test.ts` only next to public entrypoints. Every test is black-box against the package `exports` — no deep `src/` imports. Harness code lives in a sibling `-harness` package (`@pkgs/room-root-harness-ts`, `@pkgs/auth-root-harness-ts`, …). `bun test` is the only runner (`no-vitest.grit`); Solid / DOM tests run with `--conditions=browser --conditions=development --preload @pkgs/bun-test-solid-client-ts/preload`.

## Code graph

Use the [architecture checks](docs/ARCHITECTURE_CHECKS.md) for dependency direction, cycles, dead exports, duplicate code and focused verification.

Graphify turns the repo into a knowledge graph in `graphify-out/` (gitignored).
It is a pinned `mise.toml` tool, so `mise install` provides it, and a cold
workspace writes its `/graphify` (Claude Code) / `$graphify` (Codex) skill
(`bun run graphify:install`; rerun it after a version bump). Build the graph once with `graphify update .`
(AST only, no API key; a few minutes), rerun it after code changes.

- When `graphify-out/graph.json` exists, run `graphify query "<question>"`
  before your first grep or source read on a codebase question; use
  `graphify path "<A>" "<B>"` for relationships and `graphify explain "<X>"`
  for one concept. Read raw files only for the lines the graph located.
- Never run `graphify hook install` or any Graphify git hook (no git hooks, below).
- Exclusions live in [`.graphifyignore`](.graphifyignore).

For infrastructure, review the generated map rather than reading every
stack: `bun run infra:map`, then read `libs/infra-shared-ts/.cache/infra-map.html`
([`README.md`](README.md#map)).

## Semantic code tools

Serena gives agents language-server navigation and edits over MCP
(`find_symbol`, `find_referencing_symbols`, symbol-level edits). It is a pinned
`mise.toml` tool; the project is [`.serena/project.yml`](.serena/project.yml).
Every harness's MCP entry for it (`.mcp.json`, `.codex/config.toml`,
`.gemini/settings.json`, `.vscode/mcp.json`,
`opencode.json`) is generated by `bun run agents:sync` from
`libs/tools-harness-ts/scripts/sync-agent-mcp.ts`; never edit the Serena entries, and
`@libs/tools-harness-ts#ci:agent-commands` fails on drift. Windsurf and the Copilot CLI
only read per-user config, so add `mise exec -- serena start-mcp-server`
there yourself. Use the graph above to find where to look, Serena to read and
change the symbols it finds. The first start downloads the language server, so
give a client a longer MCP startup timeout (Claude Code: `MCP_TIMEOUT=60000`).

ast-grep searches and rewrites by syntax tree, not text: use it for a pattern
that grep cannot express and for a mechanical change across many call sites
(`ast-grep run -l tsx -p 'useQuery($$$ARGS)' libs`, `--rewrite` to change them),
instead of a regex over source. It is a pinned `mise.toml` tool; its `ast-grep`
(rules) and `ast-grep-outline` (file structure) skills come from
`ast-grep/agent-skill` through `skills-lock.json` into `.agents/skills`, which
Codex reads and `.claude/skills` links for Claude Code. Update them with
`bunx skills update`, never by hand. Repo-wide lint rules stay Biome plugins
(`libs/tools-harness-ts/biome-plugins/*.grit`), not ast-grep rules.

## pstack

[pstack](https://github.com/cursor/plugins/tree/main/pstack) is installed as
project skills in `.agents/skills` (Codex, Cursor, Gemini CLI, OpenCode,
Copilot), linked from `.claude/skills` for Claude Code, and recorded in
`skills-lock.json`. Start rigorous work with `/poteto-mode` (playbooks, then
the other skills as steps need them); `/poteto-help` routes a question to the
right skill. Its Claude Code subagents are `.claude/agents/poteto-agent.md`
and `.claude/agents/comment-sicko.md`; its guide and harness adapters are in
`.agents/docs/`.

- pstack skills use Cursor names (`Task`, `AskQuestion`, `generalPurpose`,
  Cursor model slugs). Outside Cursor, read
  [`.agents/docs/harness/claude-code.md`](.agents/docs/harness/claude-code.md)
  once per session and map those names to your harness's equivalents. Here
  `<pstack>` is `.agents`, and skills and subagents carry no `pstack:` prefix
  (`/poteto-mode`, `poteto-agent`).
- This repository's rules win over a pstack playbook: verification, PR flow
  and merge are as stated above.
- Update with `bunx skills update <skill>…`, never by hand; when a skill gains
  files that fail `lint:naming` or Biome, add it to `NAMING_EXEMPT` and the
  Biome excludes, as for the other third-party skills.

## Debugging

Bug reports people send become GitHub issues, each linking its full report;
in development they are stored under `.feedback/`. Before investigating reported
defects, read the open ones (`bun feedback --list`, `bun feedback --inspect <id>`).
Reporting architecture: [`pkgs/feedback-client-ts/README.md`](pkgs/feedback-client-ts/README.md).

Run `bun obs` before adding logs or rerunning a failure: `bun obs last` when
it just happened, `bun obs find <any id>` otherwise. Workflow, sources and
credentials: [`README.md`](README.md#correctness-machinery).

## `@pkgs/ui` design system

For frontend design, new screens, UI changes and visual consistency reviews,
use [`frontend-design`](.agents/skills/frontend-design/SKILL.md), including
mobile and native app surfaces.

`@pkgs/ui` is the only design-system surface: every component, prop type,
hook and theme helper is in-house under `pkgs/ui-root-client-ts/src/*` (the
game frame, boards and space shell sit beside it in `@pkgs/game-ui-client-ts`,
`@pkgs/game-board-ui-client-ts` and `@pkgs/space-ui-client-ts`, with the same
rules),
re-exported from individual module exports (`import { Button }
from '@pkgs/ui-root-client-ts/button'`). Interaction primitives use ui-sdk inside the design system.

Before using ui-sdk, follow the [ui-sdk skill](.agents/skills/ui-sdk/SKILL.md)
if installed and read `node_modules/@ui-sdk/solid/docs/llms.txt` in the owning
workspace package. To build a new component, also search
`node_modules/@ui-sdk/solid/docs/core.md` by heading and read `rendering.md`
beside it.

**How it looks** is decided once, in
[`pkgs/ui-root-client-ts/README.md`](pkgs/ui-root-client-ts/README.md): the
palette, type roles, physical materials, artwork import recipe and activity indicator. Use the shared finish and depth roles for new game pieces and controls. Screens are compositions of
components and set only their props; they never write markup, classes or
styles, and nothing anywhere picks an arbitrary value, a raw color, a step
off the 4px grid or a `dark:` variant (`design-vocabulary.ts` in every UI
package's `lint`, plus the locked Tailwind theme `src/theme.css`). A need the
components cannot express becomes a new component or variant, never markup in
a screen.

**Adding a component:** `pkgs/ui-root-client-ts/src/<name>/index.tsx`, exported through the
package's `./*` mapping; closed, typed props (token names and variants,
never `class` / `style`); style with `class` / `style`
internally; set `data-*` on the root via `dataAttrs({ component:
'<PascalName>', ... })`; colocate CSF stories, fixtures and component styles in the same slice, showing meaningful variants,
states and interactions, and a harness test.

**No golden screenshots.** A story is never compared against a committed
picture of itself; assert what it must show
([Browser checks](pkgs/ui-root-harness-ts/README.md#browser-checks)).

**Agent UI workflow:** before building, reviewing or maintaining a component or
screen, follow the [Storybook agent workflow](pkgs/ui-root-harness-ts/README.md#agent-workflow)
(discovery → reuse → stories → automated evidence → maintenance). It is the
single workflow for every harness; `/storybook-ui <task>` is its command entry
point. Use it together with the design guidance above. For a council-scored
overhaul loop, run [`ui-overhaul`](.agents/skills/ui-overhaul/SKILL.md) (polish
only) or [`ui-ux-overhaul`](.agents/skills/ui-ux-overhaul/SKILL.md) (redesign),
naming the council roster and minimum rating.

**DOM identifiers:** every host exposes `data-component="<Name>"`, and
`ScreenBase` requires `screenId` (`data-screen`); both are stripped from
production bundles (`VITE_TEST_HOOKS` keeps them). Call-site test ids
(`dataSet={{ testid }}` → `data-testid`) ship in every build — the live
critical journeys drive the real bundle by them.

### Solid reactivity

Components run once; reactivity is tracking, not re-rendering.

- Never destructure props (`function Foo({ x })`, `const { x } = props`); read
  `props.x` where it should track.
- Hooks that expose lists or status return `Accessor`s (`friends()`,
  `isLoading()`), not getter bags.
- Never derive UI once at setup; compute inside `createMemo` or a render
  branch.
- Pass `Accessor`s into subscribing hooks (`useFriendshipStatus(() =>
  props.userId)`), or remount with `<Show when={id} keyed>`.
- No JS `switch` in a component (`no-switch-in-component.grit`); use
  `<Switch>` / `<Match>`.
- Effects are split: `createEffect(compute, apply)`. `compute` tracks and
  returns values; `apply` does the side effect and returns its cleanup.
- Never write a signal or store in a component body, a memo or an effect's
  `compute`; derive instead (`createMemo`, `createSignal(() => props.x)`).
  Writes belong in handlers, `apply`, `onSettled` and async callbacks.
- Writes are batched: a read sees the new value after the microtask flush.
  Tests call `flush()` after a direct write; DOM events and virtual-clock
  timers flush on their own.
- Native attributes are attributes: `aria-*` and other enumerated
  attributes take string tokens, names are lower-case (`tabindex`), and
  conditional classes go in `class={[...]}`.

Lint: oxlint (`oxlint.config.mts`, eslint-plugin-solid, type-aware via
oxlint-tsgolint) runs the full Solid set on
`libs/tools-harness-ts/port/solid-scope.json` `dirs` / `files`; product libs get
`reactivityDirs` and `noDestructureDirs`. Suppress with
`oxlint-disable-next-line <rule>`. Unused suppressions fail.

### Mutation UX

Make every mutation's outcome obvious; pick the surface by weight:

- **Destructive or confirm-first** (sign out, leave / end space, delete,
  rename) → `MutationModal` (`idle → loading → success / error` in place,
  the loading body only past 400ms; success dismissible, errors retryable). Stay on the screen after success.
- **Lightweight, no confirm** (join or create a space) → `Button` with
  `useMutationButton` (a spinner only once the wait passes 400ms → check →
  retryable error). No `onSuccess` navigation; `successHoldMs: 0` only for
  an immediate non-route side effect.
- **Screen form save / cancel** → `FormActionsFooter` in the `ScreenBase`
  `footer` slot, never header `actions`. Leave via Cancel or breadcrumbs, never
  `router.back()` in `onSuccess`.
- **Card-level inline async** → `useAsync` + compact `SuccessState` /
  `ErrorState`.

### Wait, success and error UI

One block per state, used everywhere; a package never invents another.

- **Waiting** → `LoadingState` (a screen or section, `compact` inside a card),
  or a bare `Spinner` where one value or avatar belongs; a mutation waits on
  its `Button` (`loading`, `useMutationButton`). There are no skeletons. A wait
  is shown only for data the device does not hold yet: a screen whose rows are
  already in local SQLite never waits on the network, and a wait never sits
  beside the content in the page's flow (it replaces what it waits for).
  Never a line of caption text (lint: `no-text-only-loading.grit`).
- **Success** → `SuccessState` (`fill` in a dialog or screen, `compact` inline);
  a lightweight action shows the `useMutationButton` check. `Notice` has no
  success tone.
- **Failure** → `ErrorState` (`compact` inline) with a retry; `Notice
  tone="error"` only beside the form field or content it is about.

Centered modals take `size="small" | "medium" | "large" | "fullWidth"`
(default `medium`; confirms stay `medium`), never an ad-hoc width.

## Verification and CI

Five workflows, one contract each. Details:
[`README.md`](README.md#correctness-machinery).

| Workflow | Command | Contract |
| --- | --- | --- |
| Verify PR (`verify-pr.yml`) | `bun verify` | On a pull request, the merge-blocking run of the affected PR checks defined in [CI stage policy](docs/CI_STAGE_POLICY.md). For the full gate on a branch, dispatch Verify Nightly with `group=gate`. Keeps no test report or artifact: a failure is read from the job log. |
| Verify Nightly (`verify-nightly.yml`) | `bun verify-nightly` | Comprehensive verification and exploration on `main`, every night. Owns test reports, diagnostics and reproducibility. Never gates a merge or a deploy. |
| Release (`deploy.yml`) | `bun deploy` | Continuous production release of the one Worker in four stages: `release-build` (per-commit, concurrent: build, upload a version), `release-data` (serialized, commit-ordered: expand-only migrations and data publishers, skipped when a newer commit already claimed them), `release-promote` (serialized, no workspace: ordered compare-and-switch of 100% of traffic through one Cloudflare call, smoke check, automatic rollback within 30 seconds on failure) and `release-recover` (rolls production back only when it does not answer ok after a failed release). Verifies nothing again: Verify PR is the gate. A `rollback` dispatch redeploys an earlier version. A commit older than the live one never overwrites it; newer pending promotions supersede older pending ones; active ones finish. |
| Infra (`infra.yml`) | — | Applies the OpenTofu stacks on `main` when `libs/infra-shared-ts/tofu/**` or the plan policy change, or on dispatch: plan, policy, backup, apply. |
| Health (`health.yml`) | `bun health` | Scheduled verification that production is available and correct. Builds and promotes nothing itself; its `health:reconcile` job requests a Release of `main` when production is behind it, and reports failed runs and an absent Verify Nightly that no event reported. |

- **Heavy verification runs on hosted runners, never queued on this machine.**
  Run scoped, cached checks for the change (`bunx turbo run tc lint test --filter=<pkg>`).
  A branch dispatch is appropriate when a specific result requires that revision.
  Reuse existing results for the same revision and purpose. For
  deeper verification (a new Quint model, a property, sync and recovery code),
  dispatch `verify-nightly.yml` with a group (`gh workflow run verify-nightly.yml
  --ref <branch> -f group=random`) instead of running `bun verify-nightly`
  locally. Do not wait for, lease or serialize local capacity: anything too
  heavy to start now goes to hosted CI. An ordinary pull request never waits
  for a green nightly run.
- **One set of tests, two profiles.** `libs/tools-harness-ts/scripts/verify-profile.ts` is
  the only place verification depth differs: the depth (`release` replays the fewest drawn traces of each Quint
  model that take every bound action, at the pinned property budget;
  `nightly` replays every trace at five times the budget), the time budgets,
  and whether reports are kept. The nightly-only
  suites are existing tasks (fresh-seed property runs, determinism fuzz,
  mutants, real-browser stack runs, coverage, benchmarks). Never
  write a test that exists only for one profile.
- **A nightly finding is promoted.** Pin the failing trace in the model
  binding's `regressions`, or the shrunk input as a `// regression: <bug-id>`
  example. The pinned regression lives in its owning gate suite. Production-critical regressions belong in the PR gate.
- **The required status is `verify:end`.** A pull request runs its Turbo tasks on one runner. Dispatch and Nightly use the distributed planner and shards. Every CI job runs on a standard GitHub-hosted `ubuntu-24.04` runner: a fresh
  VM per job, never a machine that keeps files between jobs
  (the repository is public, so pull-request code is untrusted and must not
  run where a deploy later runs). CI does not check native packages or
  `test:posix` suites
  ([`docs/CI_REQUIREMENTS.md`](docs/CI_REQUIREMENTS.md#runner-operating-systems)).
  Code a CI task runs is OS-neutral: a repository path is `/`-separated
  (`slashPath` from `@pkgs/os-shared-ts/slash-path`; `no-native-relative-path.grit`
  refuses a bare `node:path` `relative()`), and nothing assumes a POSIX shell,
  `/tmp` or a tool the runner did not get from `mise.toml`.
  The ruleset requires `verify:end` before a PR auto-merges.
- **Every gate is a package-owned Turbo task.** The task list in
  `libs/tools-harness-ts/scripts/turbo-ci-run.ts` runs every gate through Turbo. There
  are no root `//#verify`, `//#ci:*`, or root lint verifications: each gate has
  explicit inputs and caching, and a new verification goes into the package it is
  about. Bespoke gates such as the Synthetic Population Worker hosting verification
  live in their owning package and join the same sharded task list. A gate
  leaf verifies and never touches the outside world, and its verdict never
  depends on the machine (never branch on `CI`). Make a slow task faster
  before raising its budget.
- **Release follows `main`.** Pushes trigger release; builds run concurrently
  per commit and only the short `release-promote` job is serialized
  (`deploy-promote`), so deployment capacity is bounded by that job, not by the
  build. A promotion switches traffic only to a commit ahead of the live one
  (GitHub compare against the live version's commit), so an older release can
  never overwrite a newer one; a newer pending promotion supersedes an older
  pending one without cancelling an active deployment.
  There is one environment, production (`{namespace}-prod`), and no dev. Release
  never waits for nightly and never re-verifies. Roll back with
  `gh workflow run deploy.yml -f rollback=true [-f version_id=<id>]`: one
  Cloudflare API call that needs nothing on `main` to build, never queued
  behind a release (`libs/infra-server-ts/scripts/rollback.ts`); the version
  ids are in each Release's job summary. Keep the rollback job free of the
  workspace: no setup action, no install. `bun health` and `bun deploy` dispatch their workflows and block
  on the verdict. `bun health:local` runs Health locally; `bun deploy:local`
  is the guarded Release workflow runner and refuses local execution before
  credentials or deployment tasks start.
- **Five workflow entry points**: Verify PR, Verify Nightly, Release, Infra and Health. CI Failure Issues, CI Watchdog and CI Budget Guard support them and belong to the `reporting` stage; every workflow file belongs to a stage in `ci-budgets.json`. Prove a change to deploy, infra,
  secrets, Workers or `health` with its unit tests and, where it reads live
  state, a Health dispatch on the branch (`gh workflow run health.yml --ref
  <branch>`), managed locally with the GitHub CLI. Release and Infra change
  production only from `main`. Never run either on the developer machine.

## Workspaces

Workspace lifecycle commands, ADE configuration and platform limits are documented
in [development environments](libs/tools-harness-ts/workspace/DEVELOPMENT_ENVIRONMENTS.md).
Keep tool-specific files generated by `bun run workspace:sync`; change the adapters in
`libs/tools-harness-ts/scripts/sync-workspace-lifecycle.ts`, never their outputs.
Setup and server startup are separate stages. Never copy credentials from another checkout.

- **Ports and previews.** Use the printed stack URLs and checkout-local manifest;
  see [workspace isolation](libs/tools-harness-ts/workspace/DEVELOPMENT_ENVIRONMENTS.md#isolation-data-and-credentials).
- **Looking at a change.** Run it locally with the workspace's one
  project script, Localhost (the product and Storybook). No pull request is
  deployed anywhere.
- **Iterating.** `bun fmt`, `bunx turbo run tc test --filter=<pkg>` (cached),
  then push. Use the [CI stage policy](docs/CI_STAGE_POLICY.md) for hosted evidence.
  `bun run git-sync` (`/git-sync`) is the one commit/push/trunk-sync step.
  PR bodies follow `.github/PULL_REQUEST_TEMPLATE.md`. `/pr-ready` drives a PR
  to Ready to merge; `/ci-workflows-green` drives Verify, Release and Health
  green; the [`ci-green`](.agents/skills/ci-green/SKILL.md) skill diagnoses
  hosted failures, reproduces them with scoped local checks and fixes every
  failure on the current branch.
- **Agent commands.** `.agents/commands/<name>.md` (with `description:`
  frontmatter) is the only source of a slash command; `bun run agents:sync`
  projects it into every harness (`.claude/commands`,
  `.opencode/commands`, `.gemini/commands`, `.github/prompts`,
  `.windsurf/workflows`, `.agents/skills`). Never edit the outputs;
  `@libs/tools-harness-ts#ci:agent-commands` fails on drift.

## Local development

- **`bun run dev`** — the localhost stack: Mockingbird Postgres, Mockingbird S3,
  simulated Google, Apple and Stripe, and N Bun API instances running
  the production Worker handler (live-update hub included) behind a load balancer, with the product web
  app in front (`/`, `/simulator`). `bun run stack` is the same
  command. Each process is its own Turborepo task (`@apps/product-ts#dev:*`).
  Tasks, ports and flags: [`README.md`](README.md#laptop).
- **`bun run dev:client`** — `@apps/product-client-ts` alone.
- **`bun run dev:harness`** — `@apps/harness-ts`: the whole system running in
  the browser tab, with a console over each node. It needs no stack.
- **`bun run sims:open`** — pick project simulators and open Simulator.app.
- **`bun db:migrate`** reconciles `DATABASE_URL` to the declared schemas;
  **`bun run db:wipe:dev`** wipes a non-production database.

Production-likeness comes from port contract suites (mem engines vs live
Postgres, Kv, ObjectStore, PubSub, billing / TTS / LLM stubs) and
the live-browser runs `HARNESS_MODE=real` (`bun run --filter @apps/product-ts
test:max`: sidecars from `@pkgs/postgres-mockingbird-server-ts` and
`@pkgs/s3-server-ts`) and `HARNESS_MODE=stack`
(`test:stack`). The harness migrates each composition once into
`<package>/.cache/harness-seed-<composition>.pgmm.json` and clones it per
`openHarness` ([`libs/harness-ts/README.md`](libs/harness-ts/README.md)).

### Auth

- **Auth is a port.** Product code knows auth only through `@pkgs/auth`
  (`AuthClientPort`, `AuthServerPort`, `AuthProviderModule`). The in-house IdP
  `@pkgs/auth-inhouse` is one vendor behind it, chosen in
  `@libs/runtime/root/server/app-auth-provider.ts` and the client env's
  `createAuthClient`. Never import it elsewhere (`import-auth-vendor.grit`),
  and never read `idp_*` tables, IdP secrets or `/auth/*` wire shapes from
  product code — extend the port.
- **Providers: Google everywhere, Apple outside production.** Simulations and
  the stack run `@crvouga/mockingbird-service-oauth`, which serves Google's
  (and Sign in with Apple's) real protocol, so the production provider code
  is what runs. `GOOGLE_IDP_ORIGIN` redirects Google (unset = real Google).
  Apple is mock-only: enabled by all five `APPLE_*` bindings, refused when
  `SECRETS_ENV=prd`. Test odd provider behavior through the mock's behavior,
  faults and `/__admin/*`, never a stubbed relying party.
- **Vendors are simulated by Mockingbird, never by in-house mocks.** Stripe
  (`@crvouga/mockingbird-service-stripe`) and Google / Apple
  (`@crvouga/mockingbird-service-oauth`) run in process in harnesses and as
  servers in the stack. A gap or divergence in a simulated vendor is an issue
  at [crvouga/mockingbird](https://github.com/crvouga/mockingbird/blob/main/docs/REPORTING_ISSUES.md),
  never a local mock or a workaround in product code.
- **Accounts link, never merge silently.** At most one identity per provider
  per user; an identity never moves; the last one cannot be removed. A new
  identity joins an existing account by address only when both addresses are
  provider-verified and neither is an Apple relay; otherwise a pending link
  waits for the person. Settings linking needs a session-bound link ticket.
  The policy is `specs/auth/`; change the spec first, then the reference
  model in `@pkgs/auth-root-harness-ts`.

### Database

- Schema changes are reconciliation only. `reconcilePostgres` in
  `@libs/runtime` brings Postgres in line; dialect drivers are
  `reconcilePostgresSchema` / `reconcileSqliteSchema`. There is no migration
  class. Root `db:migrate` runs `libs/runtime-server-ts/scripts/migrate-cli.ts`. Seed
  data stays on `@pkgs/db-migrate-shared-ts` seeders.
- **Reconciliation is closed and verified.** `@pkgs/db-schema-*` plans over a
  fixed set of non-destructive operations and a driver executes only a sealed
  plan (`sealPlan` / `assertSealedPlan`); there is no force flag, raw SQL entry
  point, table rebuild or drop. Evidence, proofs, bounds and unverified items:
  [`pkgs/db-schema-root-harness-ts/README.md`](pkgs/db-schema-root-harness-ts/README.md),
  mapped in its `formal/assurance-case.json`. A new operation or engine needs the
  Lean case, the conformance vectors, the assurance entry and a negative test in
  the same change; `tests/repository-guards.test.ts` fails on schema-changing SQL
  outside the approved emitters and `tests/assurance-case.test.ts` on missing
  evidence. Never weaken them.
- **Room authority is enforced by the kernel, and verified.** Clients send
  intentions; the room server decides, stamps server time, and takes the actor
  from the connection's registration. Client command ids may not contain a
  colon and everything the room mints does; a connection cannot be the
  scheduler, presence or service identity or carry the service grant; storage
  reads and frames are bounded. Never add a path that lets a frame carry state,
  identity or time, or that skips `authorize` and `handle`. Evidence, proofs,
  bounds and gaps: [`pkgs/room-formal-harness-ts/README.md`](pkgs/room-formal-harness-ts/README.md),
  mapped in `formal/assurance-case.json`. A new storage adapter joins
  `tests/storage-conformance.test.ts`; a new protection needs a mutant in
  `tests/mutation.test.ts`; the assurance test fails on missing evidence. Never
  weaken them.
- Tables are `defineTable` only — domain tables in a sub's
  `shared/schema/` (exported via `public/schema.ts`, registered in
  `@libs/runtime/root/app-schema`), framework tables (sync-engine, outbox, kv,
  matchmaking, `idp_*`) package-local and not in `appSchema`. The only DDL
  emitters are `@pkgs/db-schema-postgres` / `@pkgs/db-schema-sqlite`: no raw
  `.sql` schema files, no `CREATE TABLE` strings (`no-raw-create-table`).
- **Non-deploy contexts never reach production Postgres.** Every
  `DATABASE_URL` entrypoint wires `assertNonProductionSecretsEnv` and
  `assertNonProdDatabaseUrl` from `@libs/db/public/database-url-policy`
  (rejects any production env's URL and production hostnames; loopback is
  fine). A non-production API Worker asserts it on the first DB request. The
  escape hatch `ALLOW_PRODUCTION_DATABASE_URL=1` is refused by `db:wipe:dev`.

## Package layout

| Tier | Path | Contains | May import |
| --- | --- | --- | --- |
| Apps | `apps/` (`@apps/`) | deployed surfaces (`server`, `room-server`), the `product` super-app, standalone `client` | apps, libs, pkgs |
| Libs | `libs/` (`@libs/`) | product code: subs, shells, platform, `runtime`, `tools` | pkgs, plus other libs’ exported modules |
| Pkgs | `pkgs/` (`@pkgs/`) | agnostic utilities, frameworks, dev infra | pkgs only |

`pkgs/` must work in any monorepo: no brand or namespace
([`docs/BRANDING.md`](docs/BRANDING.md)), `@libs/*` or product references,
in code, comments or defaults. The tiers hold in every language;
how a Swift (or later Rust, Kotlin) package joins them is
[`docs/POLYGLOT.md`](docs/POLYGLOT.md). How subs, shells and the
composition root (`@libs/runtime`, the one package that knows every sub)
fit together, and how to add a sub, is
[`README.md`](README.md#repository).

Packages split by vertical slice and then runtime. Reusable client UI uses the component slice layout in the design-system guidance above; other packages keep flat `src/` modules.
The layout, explicit categories, import matrix and test ownership are defined
in [`README.md`](README.md#repository). Follow that layout for both libs and
framework packages. Do not recreate `use-cases/`, `shared/`, `root/`, `public/`
subdirectories outside the component slice convention. Import package modules through `./*` exports.

Package scripts live in `<pkg>/scripts/` (include `./scripts/**/*.ts` in
`tsconfig.tc.json` and the root `tsconfig.json`).
Package type-checking uses `tsconfig.tc.json` (`tsc --noEmit -p
./tsconfig.tc.json`), never a package `tsconfig.json` — that would steal files
from the root project and break cross-package rename (exception:
`apps/product-client-ts`).

Package lint enforces the import matrix with the [package boundary rules](libs/tools-harness-ts/scripts/package-boundaries.ts) and [Biome import rules](libs/tools-harness-ts/biome-plugins). Biome also checks import cycles and undeclared dependencies. The product API keeps platform engines behind injected ports and `@api-wall-ok` modules.

**Games.** The product is a game framework with pluggable games
([`GAME_FRAMEWORK.md`](libs/games-shared-ts/docs/GAME_FRAMEWORK.md)). A game
supplies only its rules, board, copy, board gesture and known examples
(`defineTurnGame`, `defineGameClient`, a `HarnessGame` with `fixtures`); the
framework owns every shared screen, lifecycle, spec and suite. Follow
[`ADDING_A_GAME.md`](libs/games-shared-ts/docs/ADDING_A_GAME.md). Games never
import each other or a registry; only `"gameRegistry"` packages compose
games, and platform code never spells a game id (`package-boundaries.ts`).
Behaviour every game shares is specified once in `specs/games/` and runs per
game; shared code suites live in `libs/games-harness-ts/tests/conformance/<area>/`.
**Billing providers** each export one `MembershipProviderModule`;
`@pkgs/billing-providers-server-ts` is the single list composition roots iterate —
never name a provider elsewhere (`import-billing-vendor.grit`).
**Runtime client config** (live-update socket URL, observability backend) is synced
`@libs/client-config`, not `VITE_*` build env.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
