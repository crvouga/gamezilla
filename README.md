# Product monorepo

Source protection, artifact evidence, and repository rename procedures:
[SOURCE_PROTECTION.md](docs/SOURCE_PROTECTION.md).

Storybook is a local and CI development tool: [Storybook development](pkgs/ui-root-harness-ts/README.md)

> **Source available, not open source.** Copyright © 2026 Chris Vouga. All
> rights reserved. This repository is public so its source can be read; that
> grants no license to use, copy, modify, distribute or commercially exploit
> it. See [`LICENSE`](LICENSE). Third-party components keep their own
> licenses. Outside contributions are not accepted
> ([`CONTRIBUTING.md`](CONTRIBUTING.md)); report security issues as described
> in [`SECURITY.md`](SECURITY.md).

The product's name, domain, artwork and external identifiers come from external `PRODUCT_IDENTITY_JSON` configuration, validated against the [identity schema](libs/product-identity/product-identity.schema.json). Identity-bearing files are ignored build outputs; rebranding rebuilds/deploys the same source commit. Setup and migration: [`docs/BRANDING.md`](docs/BRANDING.md). In this briefing `<domain>` stands for `brand.domain` and `<namespace>` for the immutable `technical.namespace`.

Local-first game platform. A person opens the app on a phone, tablet, or computer, gets a profile immediately, hosts a live space, and solves chess puzzles there with friends watching. The app works with no connection. What needs other people waits, then catches up on its own.

This file is the one briefing a fresh session should load: product, stack, and how the repo is worked. Executable product truth lives in [`specs/`](specs/). How to write a spec lives in [`specs/README.md`](specs/README.md). The injected agent contract is [`AGENTS.md`](AGENTS.md); it points here and does not restate this file. When this file and a spec disagree, the spec wins. Change product behavior by changing `specs/` first, in a `spec:` commit, then the code.

The step catalogs — [`docs/STEPS_CATALOG.md`](docs/STEPS_CATALOG.md) and each spec package's `STEPS_CATALOG.md` — are generated and gitignored: `bun install` writes them and `bun run spec:catalog` refreshes them. Package READMEs describe that package's API (`pkgs/room`, `pkgs/harness`, `pkgs/sync-engine`, and a package's own `docs/` when it has one). They are not a second copy of this file.

Public source, not open source: [`LICENSE`](LICENSE) reserves all rights, and [`CONTRIBUTING.md`](CONTRIBUTING.md) explains that outside contributions are not accepted. Repository: `external.sourceRepository` in the product identity. Package manager: Bun `1.4.2` (`mise.toml`; 1.3.x fails wildcard `.tsx` subpaths on CI). Node `>= 22`. Language of the app: English. Day boundary for limits: midnight UTC. Primary client: a phone's Chrome, including low-end Android (~2 GB). Not desktop-first, and not Capacitor.

## Market research

Keep market research in the package that owns the product area, under `docs/MARKET_RESEARCH.md`. If one package owns several areas with separate research, use `docs/<area>/MARKET_RESEARCH.md` for each. Choose one owner when several packages implement the same experience. Link to its research from the other packages.

Start the document with a plain-text Markdown title (`# Account recovery`, for example). Name the task a person wants to complete. Identify competing products and publishers, date each observation, and link to its source. For visual comparisons, include a captioned screenshot of the relevant interaction. Record what you observed, what you inferred, and which questions remain open.

Update the same document when competitors change, new evidence answers a question, or the team revisits a decision. Link each decision to the comparison that informed it and to verification of the result when available.

`bun install` generates the local domain index at `docs/MARKET_RESEARCH_INDEX.md`. Run `bun run research:index` after adding, renaming, editing, or removing research. The generator discovers documents by filename and uses their titles as index entries. Commit the source documents. Git ignores the generated index.

## Words

Scenarios name people (Alice, Bob) or a role (a guest, a member). The shared kernel is person, device, fresh device, the app, connection (offline / back online), and the team (the people who run the product).

| Say | Means |
| --- | --- |
| person, guest, account, sign in, sign out | identity. A guest already has a username, avatar, and profile. First sign-in keeps that profile. |
| sign-in method | Google or Apple. At most one of each per account. The last one stays. |
| username | `@name`, unique ignoring case, stored lowercase. |
| free account, Plus, Plus member, paid access, free access | billing. Plus is what a signed-in person pays for. |
| space, host, join, leave, end a space, open space, lobby, space link | a live place. The host created it. The host leaving ends it. Disconnecting is not leaving. |
| puzzle, draft, edition, pack, attempt, progression | shared content; vocabulary and behavior in [`specs/puzzles/`](specs/puzzles/). |
| puzzle feed, puzzle rating | the rated line-based feed; distinct from author-created puzzle content. |
| friend, friend request, block, people search, inbox, notice | social. Friends require an account and a connection. |
| note | the sync-engine's worked example of a shared row. People do not have a notes product. |

Out of vocabulary in product text and product code: user, customer, log in, tier, premium, session (for a space), invite link, game room, anonymous user. Shell chrome shows who is signed in. It does not show a plan name as a rank.

## Who someone is

Three kinds of person, from [`specs/conformance.yaml`](specs/conformance.yaml):

| Kind | How they get there | What is limited |
| --- | --- | --- |
| guest | opens the app; a real account row exists before any sign-in | 20 rated puzzle starts per UTC day. 1 open space hosted at a time. Friends, feed customization, and subscribing ask them to sign in. |
| free account | signed in, no paid access | same hosting limit (1). No daily puzzle limit. |
| Plus member | signed in, membership live, or ended inside grace | no hosting limit. No daily puzzle limit. |

Reaching a limit is an invitation (sign in, or Plus). It is never an error screen.

Paid access is per person, on every device they are signed in on, online or offline. It starts when checkout succeeds. A 7-day free trial starts on the monthly plan. A Plus member is offered to manage the membership, never a second membership on top of a live one. Leaving checkout without paying changes nothing. Subscribing needs a connection. A failed payment stays paid inside grace; the membership ends when the provider gives up on the payment. A refund removes paid access at once. Canceling in the portal keeps paid access through the period end, then for 7 days of grace. A Plus member who is offline keeps paid access for those same 7 days.

## What the app is

Bounded contexts in `specs/`. Each folder is one context. The file extension says the kind of truth: `.feature` observable behavior, `.dmn` decisions, `.qnt` what can happen over time, `.als` which snapshots are valid, `.openslo.yaml` how well it must work.

| Context | Code | What it is |
| --- | --- | --- |
| Identity | `@libs/profile` (`specs/profile/`) | Guest from the first open. Sign in with Google (everywhere) or Apple (outside production) on any device. Sign out is per device and works offline. Sign out everywhere catches an offline device when it returns. Username and avatar edits stick. |
| Auth | `@pkgs/auth` + `@pkgs/auth-inhouse`, product wiring in `@libs/auth` (`specs/auth/`) | Each Google or Apple account belongs to exactly one account in the app. A matching account is confirmed before a new outside account is added. An unverified address match waits until the person proves it. Accounts never merge silently. An identity never moves. The last sign-in method stays. Provider trouble does not let anyone into the wrong account. A sign-in lasts until sign-out or it lapses. |
| App | `@libs/client-app`, `@libs/runtime` (`specs/runtime/`) | Opens onto the Spaces tab, including with no connection after the first open. Tabs: Spaces, Notifications, Profile. Settings is reached from the tabs; sound preferences stay on the device and About shows the installed version. An unknown address says so and offers the way back to Spaces. An app too old is told to update and keeps what is on the device. Usable without sight and without a mouse. |
| Spaces | `@libs/spaces` | Metadata reads use local SQLite and writes use mutations. Room state, history and pending commands persist on the host device; local opening completes before the background transport connects. Server admission and fanout follow the host's active connection. Product contract: [`specs/spaces/`](specs/spaces/). |
| Games | `@libs/game-menu`, `@libs/game-session`, `@libs/game-matchmaking`, registries `@libs/games` (`specs/games/`) | What every game offers alike: the game's choices, game sessions with people and bots, turns, finding an opponent, matched games (aborts, draws, rematches, results), history and review, shown to the whole space. Each scenario runs once per registered game offering it. Framework: [`GAME_FRAMEWORK.md`](libs/games-shared-ts/docs/GAME_FRAMEWORK.md); adding a game: [`ADDING_A_GAME.md`](libs/games-shared-ts/docs/ADDING_A_GAME.md). |
| Connect Four | `@libs/connect-four` (`specs/connect-four/`) | Seven columns, gravity, four in a row, the full-board draw, Hard bots. Everything else is the shared game platform's. |
| Chess | `@libs/chess`, board in `@pkgs/chess-board` | A registered game (`GAME_DEFINITIONS` in `libs/games-shared-ts/src/game-plugins.ts`) with puzzles beside the shared game choices. An endless puzzle feed inside the host's space. Friends watch the same line. Rating, accuracy, and a game log stay honest online and offline. Hint, retry, skip, solution, clock. Feed settings (themes, rating window) require an account and sync across devices. Guest progress carries into the account on sign-in. The pool rejects puzzles that cannot be solved. |
| Puzzles | `@libs/game-puzzle` (`specs/puzzles/`) | Shared content storage, mutation replay, scoped queries, authoring and player screens. Integration: [`ADDING_A_PUZZLE_GAME.md`](libs/games-shared-ts/docs/ADDING_A_PUZZLE_GAME.md). |
| Numberlink | `@libs/numberlink` (`specs/numberlink/`) | Registered puzzle-content rules, renderer and visual editor using the shared Puzzles lifecycle. App flows: [`numberlink-packs.feature`](specs/journeys/numberlink-packs.feature). |
| Sokoban | `@libs/sokoban` (`specs/sokoban/`) | Registered puzzle-content rules (moves, pushes, completion), keyboard/touch player, board builder, bundled starter pack and publication proof by replayed playtest, using the shared Puzzles lifecycle. App flows: [`sokoban-packs.feature`](specs/journeys/sokoban-packs.feature). |
| Friends | `@libs/friends`, search UI `@libs/search`, inbox `@libs/notifications` | Ask, accept, decline, cancel, remove, block, unblock. People search. Profile changes reach other people. An open space a friend is in shows up. Needs an account and a connection. |
| Billing | `@libs/billing`, providers `@pkgs/billing-stripe` and `@pkgs/billing-paddle` via `@pkgs/billing-providers-server-ts` | See the plans, subscribe, trial, renew, switch monthly/yearly, switch provider, portal, cancel, resubscribe, failed card, expired card, refund, Plus credit when switching plans. Membership is managed by the person. |
| Sync | `@pkgs/sync-engine` (`specs/sync-engine/`) | Shared rows (spec'd as notes) show at once, survive crash, offline, and app update, and count once. Leave a shared place and rejoin to catch up. Some actions are online-only and do not fire later. Server arrival order wins. |
| Room | `@pkgs/room` (`specs/room/`) | One live topic. Shared tally, who is in the room, who owns it, timed match. Same picture after offline time or a crash. This is the session engine spaces and games sit on. It is separate from sync. |
| Matchmaking | `specs/matchmaking/`, engine `@pkgs/matchmaking` | People waiting are paired with someone they accept who accepts them. A match already made is kept. Specified. Not in the shipped sub fold (`APP_SUBS`). |
| Live checks | `@synthetic` on the owning feature | Promises a live environment keeps right now, seen by the team from outside: reach the app, sign in, serve people, spaces, live updates, uploads, payments real only in production, outside services, request trail, find a person's trouble, environment matches the plan. |
| Journeys | `specs/journeys/` | Flows that must not break where people use the app: open past the opening screen, Google sign-in and the way back, sign out, host a space and end it, start a puzzle, keep an avatar edit, people search, see what Plus offers. Plus [`specs/journeys/join-and-offline.feature`](specs/journeys/join-and-offline.feature). |

### Capabilities

Each is one decision table. Enforcement is `@libs/permissions` only.

| Person may… | Context | Decision |
| --- | --- | --- |
| keep a friends list, use people search, get notifications | friends | access |
| see the billing plans, subscribe, use the billing portal | billing | access |
| wait for a match | matchmaking | access |
| play puzzles | chess | access |
| customize the puzzle feed | chess | access |
| solve a rated puzzle | chess | daily-puzzle-limit (20/day, guests, midnight UTC) |
| create a space, join a space | spaces | access |
| host another open space | spaces | hosting-limit (1 for guest and free account) |
| leave, rename, end, manage members, make the game choice | spaces | space-roles (host) |

### Promises a rewrite keeps

- A space link keeps taking whoever opens it to that space.
- Every address the app shows keeps working. An address that leads nowhere says so and offers a way back.
- An older app is told to update and keeps everything saved on the device.
- The team can always ask a live environment whether it is well.

Promised environments: a phone's web browser (Chrome, the primary way), online, offline for as long as people keep using it, an app one version behind, English, UTC.

### Critical journeys

Opening, Google sign-in with a way back, sign out, host then end a space, a puzzle ready to play, an avatar edit kept, people search returns an answer, Plus plans are visible. Joining from a link, and opening with no connection, is its own feature. Production hosts these inside the free-account one-space limit, so a journey ends leftover spaces before it creates another.

## How the running system is shaped

Two data planes.

**Sync** is the system of record for durable rows (profile, friends, billing facts, puzzle history, space membership). The device reads and writes local SQLite. A write is a mutation: applied locally in the same transaction, queued, uploaded. The server replays it in one Postgres transaction as the signed-in person and pushes the change to subscribed devices. Mutation definitions decide conflicts: ordinary rows use server arrival order; puzzle drafts, pack order and attempt continuations use expected-head checks and retained copies ([implementation](libs/games-shared-ts/docs/ADDING_A_PUZZLE_GAME.md#reuse-the-shared-lifecycle)). Domain rows are removed by setting `deleted_at`. UI reads filter `deleted_at IS NULL`. Merge upserts snapshot rows and rebases pending mutations on top. Statistics, aggregates and leaderboards are query results the server computes and the device stores as whole snapshots (`defineQuery({ result })`), read through the same `createQuery` and kept offline. Wire protocol is v4 (`x-sync-protocol: 4`); an older client gets `upgrade_required` and its local database is kept. Hydration is `POST /api/query` on connect plus pubsub pushes. Mutations drain through `POST /api/mutations`. Live updates are an invalidation signal over one WebSocket per device to the Worker's pub/sub hub (`/api/pubsub`, a Durable Object). A missed message is recovered by refetching from Postgres.

**Room** is the live session for one topic, usually `space:<id>`. The room packages keep one authoritative event log. The client runs the same `RoomModule` for instant feedback; the server validates and orders. Optimistic commands queue and flush. Durable Objects host rooms in production. Time-sensitive rules (clocks, deadlines) are schedules the server wakes. Room state is not the SQL sync log. See [Room packages](#room-packages) for the architecture and API guide.

**Permissions** answer every "may this person…?". Client: `useCan` / `useDecision` / `usePermissions`. Mutation body: `requireInMutation` / `decideInMutation`. Server route: `requirePermission`. A denial renders through `DenialSurface` or `useUnlock` from policy `unlockRefs`. Product code outside auth, billing, and permissions does not read anonymous-vs-signed-in flags, does not query billing tables for access, and does not name a role or a plan.

**Auth on the wire.** Token only. The API does not read or set cookies. Requests carry `Authorization: Bearer <session-token>` and the install id in `x-anon-id`. One current person per install. Several sign-in methods can sit on one account. Local SQLite on the web client is not encrypted at rest. Each account has its own file (`user_<shortId>`), so one account's queries do not read another's rows. Do not put secrets, or data that must not be lost with the device, only on the device.

**Composition.** A sub can contain subs of the same kind. Folding a node walks that node, then the subs it contains, in listed order, and leaves out anything outside that subtree. A repeated name, a repeated owned table, or a walk that re-enters a node fails. `@libs/runtime` is the only package that lists the shipped product, and that list stays flat: auth, account-privacy, profile, client-config, spaces, friends, notifications, chess, billing, permissions, synthetic-population. `APP_SUBS` in `libs/runtime-shared-ts/src/app-subs.ts` folds schema, queries, topics, and mutations. `APP_SUB_CLIENTS` folds routes and chrome, and also mounts search between notifications and billing. Order matters: profile is outermost, friends mounts above notifications. Sibling product subs do not import each other. Cross-sub needs are ports the composition root fills (`readsForeign` is the checked exception). Shells (`@libs/client-app`, `@libs/server-app`) take the sub list as an argument, so a test boots one sub or the whole flat list with the same code. Call `defineSub`, `defineSubClient`, and `defineSubServer` from `@libs/sub-shared-ts` and `@libs/sub-client-ts`.

```text
device UI (Solid)
  useQuery  -> local SQLite (sqlite-wasm, one file per account)
  mutate()  -> local txn + outbound queue
        |  POST /api/mutations   POST /api/query   WebSocket /api/pubsub (invalidation)
        v
Application Worker (Hono API, client assets and rooms)
  authn -> permission -> replay mutation in one Postgres txn
  notify channels
        |
        +--> PlanetScale Postgres (single node) via Hyperdrive
        +--> Durable Object per topic
        +--> R2 for uploads
```

## Repository

Bun workspaces: `apps/*`, `libs/*`, `pkgs/*`.

| Tier | Path | May import | Holds |
| --- | --- | --- | --- |
| Apps `@apps/` | `apps/` | apps, libs, pkgs | deployed surfaces |
| Libs `@libs/` | `libs/` | pkgs, other libs' `public/` | product subs, shells, runtime |
| Pkgs `@pkgs/` | `pkgs/` | pkgs only | frameworks. No brand or namespace, `@libs/*`, or product names anywhere in these packages |

| App | Role |
| --- | --- |
| `@apps/product-client-ts` | Vite shell: `index.html`, web manifest, bundle budget. `bun run dev:client` runs it alone. |
| `@apps/product-api-ts` | API and room modules, plus the local API server the API check runs against. Source is isomorphic; `pg` and `node:*` only behind ports in modules marked `@api-wall-ok`. |
| `@apps/product-ts` | Application Worker (client assets, API, schedules and rooms); web app, simulator and localhost stack. |
| `@apps/harness-ts` | The harness: the whole system running in one browser tab with a console over each node. A site of its own (`bun run dev:harness`). |
| `@apps/product-client-swift` | Native SwiftUI iOS shell: the product name on an empty screen, linking `@pkgs/clock-shared-swift`. No product features yet ([`docs/POLYGLOT.md`](docs/POLYGLOT.md)). |

| Platform lib | Role |
| --- | --- |
| `@libs/runtime` | Composition root, migrations, schema snapshot. |
| `@libs/sub` | Manifest algebra. Imports no product sub. |
| `@libs/client-app` | Providers, router, chrome, sync boot. |
| `@libs/server-app` | Request scope, auth, sync, rooms. |
| `@libs/client-config` | Synced runtime config (live-update socket URL, observability). Not `VITE_*`. |
| `@libs/permissions` | The only access decisions. |
| `@libs/secrets` | Infisical registry and `secrets-run`. |
| `@libs/infra` | OpenTofu. The only place infrastructure is declared. |
| `@libs/harness-ts` | Product spec runner. |
| `@libs/tools-harness-ts` | Lint, CI, git-sync, naming, spec verifications. |
| `@libs/games` | The game registries (`GAME_DEFINITIONS`, `GAME_CLIENT_DEFINITIONS`, `HARNESS_GAMES`, and the derived `PLAYABLE_GAME_DEFINITIONS` / `TURN_GAMES` / `GAME_AUTOMATIONS`): Chess, Connect Four, Battleship, Numberlink, Sokoban, Quoridor, Hearts, Pong and Light Cycles. Turn-only registries and conformance enroll only games with a turn engine. With the runtime, the only packages that compose games (`"gameRegistry": true`); `@libs/games-harness-ts` also holds the game × capability conformance matrix. |
| `@libs/observability` | Product telemetry wiring. |

Packages split by vertical slice first, then by runtime. Both `libs/` and
`pkgs/` use flat source modules:

```text
libs/chess-puzzle-client-ts/src/puzzle-screen.tsx
libs/chess-puzzle-shared-ts/src/start-puzzle-mutation.ts
libs/chess-puzzle-server-ts/src/seed.ts
libs/chess-puzzle-harness-ts/src/puzzle-system.ts
libs/chess-puzzle-harness-ts/tests/puzzle.test.ts
```

The paths above illustrate the layout. A package has `src/`, `tests/`, and
`scripts/` only as needed. `src/` stays flat: no `root/`, `public/`, `shared/`,
`use-cases/`, or directory index barrels. Reusable client UI in `pkgs/` uses component slices instead: `src/<component>/index.tsx` is the implementation, with local styles, source JSDoc, stories and fixtures beside it. Shared foundations and preview-only scaffolding stay shared. Split an independent
use case into another package instead. Export individual modules as `./*`;
import them as `@libs/chess-puzzle-shared-ts/start-puzzle-mutation`. Use relative
imports inside the package. Do not create empty packages for unused layers.

Every manifest explicitly declares `category` and `language` (`typescript`,
`swift`, or `neutral`); native packages also declare `platforms`. A new
Every package's name ends in its language suffix after the runtime suffix
(`@libs/chess-puzzle-client-ts`, `@pkgs/clock-shared-swift`), checked by
`@libs/tools-harness-ts#ci:package-names`. The workspace's shape is also
checked for Turbo cache hits (`@libs/tools-harness-ts#ci:cache-hygiene`,
[`docs/CI_REQUIREMENTS.md`](docs/CI_REQUIREMENTS.md#cache-friendly-structure)). Languages,
toolchains, hosts and native CI: [`docs/POLYGLOT.md`](docs/POLYGLOT.md).
Runtime packages use:

| Category | Suffix | Root form | May import |
| --- | --- | --- | --- |
| `client` | `-client` | `-root-client` | client, isomorphic |
| `server` | `-server` | `-root-server` | server, isomorphic |
| `isomorphic` | `-shared` | `-root-shared` | isomorphic |

When a package joins more-specific packages with the same prefix, `root`
precedes its runtime suffix so the runtime stays last (for example,
`@libs/chess-root-client-ts` beside `@libs/chess-puzzle-client-ts`). Test composition
uses the separate `harness` category (`-harness` or `-root-harness`), which may
compose all three runtimes. Production packages cannot depend on harness
packages. Tests and tooling may use other runtimes in `devDependencies`;
production `src/` imports still obey their category, regardless of which
manifest field declares the dependency. `package-boundaries.ts` enforces these
rules in each package's cached lint, including source imports and flatness.

A sub exports manifests from the corresponding packages: `SubManifest`
(tables, topics, queries, mutations), `SubClient` (routes, chrome), and
`SubServer` (HTTP, outbox, pubsub). A sub may list nested subs of the same
kind. The `runtime` family composes the shipped flat list; `app` and `sub`
packages stay independent of individual product subs.

Tests live in the package that owns their runtime. Pure tests accompany shared
modules, browser tests accompany client modules, and server tests accompany
server modules. Tests that compose runtimes live in the slice's harness
package; tests spanning product subs live in `@libs/runtime-harness-ts`.
Framework behavior is tested through one kitchen-sink example app in the
framework's harness package, with flat example modules. Test consumers import
package exports, never another package's source paths.

Cross-sub table reads that exist today: `permissions` reads `billing_subscriptions` (so billing reruns every sub spec); `spaces` reads `friends_friendships` (spaces specs live in `@libs/friends`); `search` reads friends' search query and `friends_blocks` (people search lives in `@libs/friends`). Prefer a port the composition root fills.

### Framework packages that matter

| Need | Package |
| --- | --- |
| UI components, tokens, theme | `@pkgs/ui` (in-house only; no third-party component library) |
| Solid context helpers | `@pkgs/solid-context-client-ts` |
| Local-first sync | `@pkgs/sync-engine` entries: `client`, `server`, `shared`, `harness`, `solid` |
| SQL tables | `@pkgs/db-schema`, emitted by `@pkgs/db-schema-postgres` and `@pkgs/db-schema-sqlite` |
| SQL clients | `@pkgs/sql-client-sqlite-web` (browser), `@pkgs/sql-client-postgres` (server) |
| Migrations | `@pkgs/db-migrate-shared-ts`, composed by `PostgresMigrationRunner` in `@libs/runtime` |
| Live sessions | [Room packages](#room-packages): shared game rules, optimistic clients, authoritative servers, platform adapters and a deterministic harness |
| Clock, timers | `@pkgs/clock` |
| HTTP | `@pkgs/http-client` |
| Ids and randomness | `@pkgs/uuid` (`createId`, `random`) |
| Auth port | `@pkgs/auth`; vendor `@pkgs/auth-inhouse` |
| Billing port | `@pkgs/billing-root-shared-ts`; vendors stripe and paddle, listed only in `@pkgs/billing-providers-server-ts` |
| Object storage | `@pkgs/object-store`; S3/R2 `@pkgs/object-store-s3`; browser OPFS `@pkgs/object-store-opfs-shared-ts` |
| Pubsub | `@pkgs/pubsub-root-shared-ts`; WebSocket client `@pkgs/pubsub-websocket-shared-ts`, hub and Durable Object `@pkgs/pubsub-websocket-server-ts` |
| Key-value | `@pkgs/kv` |
| Spec languages | `@pkgs/gherkin`, `@pkgs/quint`, `@pkgs/dmn`, `@pkgs/alloy`, `@pkgs/openslo` |
| Property tests | `@pkgs/property-shared-ts` (`assertProperty` only) |
| Chess rules and board | `@pkgs/chess-rules-shared-ts`, `@pkgs/chess-board-core-shared-ts`, `@pkgs/chess-board` |
| Rating math | `@pkgs/glicko2-shared-ts` |
| i18n | Lingui (`@pkgs/i18n-shared-ts`). Catalogs compile to `libs/client-app`. |
| Observability | `@pkgs/observability`, CLI `@pkgs/observability-cli` (`bun obs`) |
| Assert-and-crash | `@pkgs/assert-root-shared-ts` |

Reusable UI is developed in Storybook first (`bun storybook`), using production
components without the app stack. Discovery, manifests, deterministic stories,
coverage and automated verification are documented in the
[Storybook agent workflow](pkgs/ui-root-harness-ts/README.md#agent-workflow),
also available through `/storybook-ui <task>` in supported agent harnesses.

UI is Solid. Components run once; reactivity tracks. Read `props.x` in the component body (never destructure props). Style with `class` and `@pkgs/ui` tokens. `style` is only for dynamic values classes cannot express. `data-component` and `data-screen` exist for tests and are stripped from production bundles. `data-testid` ships in every build because live journeys drive the real bundle by it. Mutation weight picks the widget: `MutationModal` for confirm-first actions, `useMutationButton` for lightweight actions, `FormActionsFooter` for screen forms.

## Room packages

Use rooms when several connected participants need to act on the same live
game state. A **topic** identifies an instance, such as `space:<id>`; a
**module name** identifies the rules that instance runs. A host may serve
several modules, but each `(topic, module)` needs one authority that orders
commands. Room events and the SQL sync engine are separate data planes.

`@pkgs/room` is the family name, not an importable package. Import the explicit
subpaths below. The [room API guide](pkgs/room-root-shared-ts/README.md) contains
the public contracts and complete examples.

```mermaid
flowchart LR
  Game["Game: RoomModule"] --> Client["room-root-client-ts<br/>RoomClient + Solid bindings"]
  Game --> Server["room-root-server-ts<br/>RoomServer"]
  Client --> Web["room-adapter-web-shared-ts<br/>WebSocket transport + browser storage"]
  Web <-->|"room wire protocol"| Host["Bun or Durable Object host adapter"]
  Host --> Server
  Server --> Runtime["Optional RoomRuntime<br/>inputs, simulation, snapshots"]
  Server --> Storage["RoomStorage<br/>events, retry outcomes, checkpoint"]
  Harness["room-root-harness-ts<br/>virtual time + network faults"] --> Client
  Harness --> Server
  Harness --> Memory["room-adapter-memory-shared-ts"]
```

Arrows mean “uses or supplies,” except the bidirectional network link.
The shared package defines the contracts used by all of these layers.

| Package | Responsibility and entry points |
| --- | --- |
| `@pkgs/room-root-shared-ts` | Game authoring through `/module` (`defineRoomModule`), domain types through `/types`, optional execution through `/runtime`; storage, transport and effect ports |
| `@pkgs/room-root-client-ts` | `/room-client` (`RoomClient`): local hydration, prediction, outbound queue and reconciliation; `/room-signals` and `/room-clients-context` for Solid |
| `@pkgs/room-root-server-ts` | `/room-server` (`RoomServer`): authorization, serial command processing, durable commits, replay and runtime ownership |
| `@pkgs/room-adapter-web-shared-ts` | `/websocket-transport` (`WebSocketRoomTransport`) and `/client-storage` (`WebClientStorage`) |
| `@pkgs/room-adapter-bun-server-ts` | `/bun-room-host` (`createBunRoomHost`): Bun socket lifecycle with in-memory room storage; the caller routes a topic to one instance |
| `@pkgs/room-adapter-durable-object-server-ts` | `/adapter` (`createDurableObjectAdapter`): production host class with persistent storage, hibernating sockets and alarm-driven schedules |
| `@pkgs/room-adapter-durable-object-shared-ts` | Durable Object storage, schedule and platform contracts used by the host adapter |
| `@pkgs/room-adapter-memory-shared-ts` | In-memory client/server storage and loopback transport for deterministic execution |
| `@pkgs/room-root-harness-ts` | `/boot-loopback` for an in-process client/server pair; `/system` and `/module-conformance` for fault scenarios and rule validation. Adapter harness packages verify their respective hosts. |
| `@pkgs/room-formal-harness-ts` | Lean proofs, TLA+ models, the machine-readable assurance case, adversarial simulation, storage-contract conformance and source mutants for the whole room family. See its [README](pkgs/room-formal-harness-ts/README.md) for the authority model, threat model and known limits. |

### One game definition for turns and continuous play

Start with `defineRoomModule({ name, initialState, handle, reduce })`.
`handle` turns a command into accepted events and optional effects, or a
refusal. `reduce` folds an event into state. Both are pure: the client uses
them to predict a move, and the server uses them to decide and replay it.
The factory supplies canonical hashing and empty effect recovery by default.

Turn-based games normally stop there, adding `ScheduleEffect` and
`recoverEffects` for deadlines. Continuous games keep those same durable
rules and add `createRuntime(ports)` for high-frequency inputs and simulation.
The host alone creates that runtime. A game can combine both styles without
changing clients, storage or transports.

| Send with | Use for | What the room guarantees |
| --- | --- | --- |
| `room.dispatch(payload)` | Moves, match transitions and durable choices | Optimistic prediction, persisted outbound queue, server deduplication, ordered committed events and reconnect replay |
| `room.sendSignal(payload)` | Steering and other transient controls | Delivery over the authenticated connection while synchronized; no offline queue or durable deduplication |
| Runtime `publish(payload)` | Live snapshots | Transient fanout, optionally restricted to actor IDs; the game owns input sequencing and interpolation |
| Runtime `commit(id, payload)` | A simulation result that must become durable | Re-enters the ordinary command handler and commit path |

Read the guide in use order:

1. [Define a module](pkgs/room-root-shared-ts/README.md#define-a-module): validated messages, namespaced state, command decisions and event reduction.
2. [Open a client](pkgs/room-root-shared-ts/README.md#open-a-client): inject ports, subscribe, dispatch, observe confirmation and clean up.
3. [Choose a host](pkgs/room-root-shared-ts/README.md#choose-a-host): Bun, Durable Objects, or a custom `RoomServer` composition.
4. [Add deadlines](pkgs/room-root-shared-ts/README.md#deadlines-and-effects) or [real-time execution](pkgs/room-root-shared-ts/README.md#real-time-execution) as the game needs them.
5. [Verify the game](pkgs/room-root-shared-ts/README.md#verify-the-game) using the same module and injected ports under virtual time.

## Infrastructure

Three rules cover every deployed resource.

**Infrastructure as code.** OpenTofu under `libs/infra-shared-ts/tofu` is the only declaration. Modules and stacks name no environment. Shared values are `global.tfvars.json`. Per-environment values are only `envs/prd.tfvars.json` (`protection: "production"`) and `envs/dev.tfvars.json` (`protection: "standard"`). TypeScript, scripts, and consoles do not create, change, or delete infrastructure (`no-infra-outside-tofu.grit`). `scripts/tofu.ts` is the only way OpenTofu runs: plan, policy, state backup, apply.

**Zero ops.** Growth adds usage and cost. It adds no servers, clusters, replicas, shards, nodes to patch, or pools to size. A bigger day is a bigger bill.

**Web scale.** This is the architecture at Google, YouTube, Facebook, and GitHub scale. Workers, the CDN, Durable Objects and R2 already run at that size. Application code owns logical keys (`gameId`, `queryHash`, partition keys, object keys). Providers own placement, routing, and capacity. Postgres is `us-east`, and the Worker is placed beside it. Each environment's database is one single-node PlanetScale Postgres branch (`PS-DEV`), not Neki.

The Worker carries invalidation itself. Postgres is the record. A missed message is recovered by refetching. Each device keeps one WebSocket on `/api/pubsub`. The gateway checks its session and decides the topics it may hear from the stored rows: its own, the runtime config, and what each sub grants through `pubsubTopics`. Topics behind a permission go through `@libs/permissions`. The socket then joins the pub/sub hub, one Durable Object (`PubSubHubDurableObject`) that keeps subscriptions in its storage and accepts sockets through the WebSocket Hibernation API, so an idle connection costs nothing. The Worker publishes by calling the hub directly. The hub ships and rolls back with the Worker version, and nothing outside Cloudflare takes part. A single hub is the accepted ceiling: sharding it by connection is the next step if one object's throughput is ever reached. PlanetScale has no local mode, so `bun run dev` uses Mockingbird Postgres. The localhost stack's API instances hold the same hub in process, and the balancer sends every hub socket and publish to one of them. The Laptop section is the rest of that substitute.

### Map

The diagram follows a device through one deployed environment. After a change, the Worker publishes an invalidation and the device fetches fresh rows through the API.

```mermaid
flowchart TD
    accTitle: Application infrastructure in one environment
    accDescr: Devices use the product Worker for API requests and for change notifications over a WebSocket. The Worker accesses Postgres through Hyperdrive, stores uploads in R2, connects live rooms to Durable Objects and publishes invalidations to the pub/sub hub Durable Object.
    device["Device · local SQLite"]
    device -->|HTTPS| edge["Product hostnames"]
    subgraph cf["Cloudflare"]
        edge --> worker["Product Worker · API and client assets"]
        worker -->|SQL| pool["Hyperdrive"]
        worker -->|Uploads| files["R2 object storage"]
        worker -->|Live rooms| rooms["Durable Objects"]
        worker -->|Publish invalidation| hub["Pub/sub hub · Durable Object"]
    end
    pool --> db["PlanetScale Postgres"]
    hub -->|WebSocket /api/pubsub| device
```

**Review the whole infrastructure at a glance in the generated map.** Every Release attaches the map of what it shipped as the `infra-map` artifact, kept for three days like every other artifact; to open the one for production:

```sh
gh run download "$(gh run list --workflow deploy.yml --branch main --status success --limit 1 --json databaseId --jq '.[0].databaseId')" --name infra-map --dir .cache/infra-map
open .cache/infra-map/infra-map.html   # xdg-open on Linux
```

On a checkout (an agent, or to see a branch's changes), `bun run infra:map` writes the same page to `libs/infra-shared-ts/.cache/infra-map.html` in under a second. It opens on a **system overview**, one picture of everything: the GitHub Actions workflows and what each applies, releases, checks or destroys; the global stacks; and each environment from foundation through the Worker (its assets, Durable Objects, schedule and telemetry from `apps/product-ts/wrangler.toml`) and edge to the hostnames people reach. Below it are every stack, module and resource, the topology between them, and a logo and console link for each, per environment. It is evaluated from `libs/infra-shared-ts/tofu`, `policy/stateful.rego`, `.github/workflows`, the Worker's wrangler file and the `apply:`/`drift:` task table in `libs/infra-server-ts/package.json` alone (no credentials, state or network), so it cannot drift and the same sources produce the same bytes: `bun install` regenerates it, `libs/infra-shared-ts/tests/infra-map.test.ts` fails when a declared resource is missing from it or a resource type has no title, logo or console link (add the type to `src/infra-kinds-<provider>.ts`), and `tests/infra-system.test.ts` fails when a workflow's infra task, a stack or a Durable Object binding is missing from the overview.

### Global, once (bootstrap)

A person establishes bootstrap once. CI subsequently manages repository configuration through the scoped OpenTofu path in [git hygiene](#git-hygiene).

| Resource | Why |
| --- | --- |
| R2 bucket `<namespace>-tofu-state` and its scoped token | Encrypted state for every stack, key `<stack>/<env>.tfstate`, passphrase `TOFU_STATE_PASSPHRASE`. Losing the bucket loses the record of what OpenTofu owns. `prevent_destroy`. |
| Infisical environment `shared`, and the state-credential secrets in it | Account-wide secrets live once. Every environment imports them, so a rotation is one edit. `prevent_destroy`. |
| Grafana Cloud stack | One stack (the free plan allows one). Telemetry for every environment, told apart by `deployment.environment.name`. `prevent_destroy`. |
| Infisical OIDC identity for this repository | GitHub Actions reads and writes secrets with its OIDC job token. |
| GitHub repository settings and `main` protection | [Git hygiene](#git-hygiene) defines merge, branch and security policy. Dependabot alerts and security updates are on; Actions requires SHA-pinned actions. `production` accepts deployments from `main` only. Repository and ruleset are `prevent_destroy`. |
| GitHub Actions variables for this repository | Bootstrap provisions `SECRETS_IDENTITY_ID` and `SECRETS_PROJECT_ID` through the GitHub provider. |

GitHub policy lives in `libs/infra-shared-ts/tofu/modules/repository` under the bootstrap stack,
using the locked `integrations/github` provider. CI reconciliation is defined in [git hygiene](#git-hygiene). `global.tfvars.json` records
the visibility, homepage, enabled Issues, disabled Projects/Wiki/Discussions,
and existing environment names (`allow_forking` is not sent for a user-owned
repository). Publishing the repository is the one edit `visibility` →
`public`; the same apply turns on secret scanning and push protection.
The ruleset requires `verify:end` before a PR merges, over the checks a pull request runs (`PR_TASKS` in `ci-stage.ts`). The current Release ships the merge commit without testing it again. This is an unresolved gap under the [mandatory delivery practices](docs/CD_PRACTICES.md).
No merge queue is added.

To review drift from the repository root:

```bash
SECRETS_ENV=prd bun run libs/secrets-server-ts/scripts/secrets-run.ts -- bun run --filter @libs/infra-server-ts plan:bootstrap
bun run infra:bootstrap # review and restore through the guarded apply path
```

The wrapper runs OpenTofu plan → deletion policy → encrypted state backup →
apply. `GITHUB_ADMIN_TOKEN` comes from Infisical and becomes the provider's
`GITHUB_TOKEN`; CI's workflow token has no repository-administration role.
The admin token needs repository Administration, Contents, Actions, and
Environments write access (a classic token needs `repo`); organization policy
may further restrict changes. Neither CI nor an administrator has a ruleset
bypass. The existing repository address and import are retained. Default-branch,
Actions, Dependabot, both variables, and all four environment settings are
adopted by import blocks on apply, never recreated. The old protection state
address is forgotten without deleting any safeguard; the inspected repository
had no legacy branch protection or ruleset to import.

If CI cannot authenticate after a repository transfer, a person can restore
only the existing Infisical CI identity with `bun run infra:bootstrap
--recover-ci-identity`. Select the matching local Infisical login with
`INFISICAL_PROFILE` when the CLI has multiple accounts. This recovery uses
the declared bootstrap module, existing encrypted remote state, deletion
policy and state backup. It permits only in-place identity updates. It cannot
initialize a new bootstrap or change other resources. This is an emergency
repair; run the full guarded bootstrap to reconcile repository settings as well.

Actions stay enabled for any action source (`all`), but only pinned to a full
commit SHA (`sha_pinning_required`). Workflow tokens default to read and cannot approve PRs;
workflow/job `permissions` grant the existing artifact, OIDC, and branch-cleanup
privileges. The declared variables are `SECRETS_IDENTITY_ID` and
`SECRETS_PROJECT_ID`; there are no repository or environment secrets or
environment variables. Environment names and their
empty approval policies are preserved; `production` is used by the workflow,
and the other existing names retain deployment history. Admin environment
bypass has no approval rules to bypass and confers no access around main's
ruleset. Repository merge requirements are defined in [git hygiene](#git-hygiene). Dependabot alerts and security
updates are enabled; GitHub secret scanning with push protection is enabled
whenever the declared visibility is public (a private repository would need
paid Secret Protection); the required verification's gitleaks scan runs
either way. The
locked provider 6.13 advertises `code_security` and
`secret_scanning_non_provider_patterns` but omits both from
[`calculateSecurityAndAnalysis` and `flattenSecurityAndAnalysis`](https://github.com/integrations/terraform-provider-github/blob/v6.13.0/github/resource_github_repository.go).
Those two API settings were observed disabled and cannot be managed reliably
until that provider limitation is fixed; declaring them causes perpetual drift.
Enable supported security features by a reviewed IaC change when desired/licensed. Runtime
credentials remain in Infisical via OIDC. Never manage plaintext Actions secrets
through this module: sensitive Terraform inputs can still enter state. The
existing OpenTofu backend encrypts both state and saved plans.

### Fleet (Infra)

To provision the fleet from a laptop after bootstrap:

```sh
bun run secrets:login # once per project on this machine
bun run infra:fleet
bun run secrets:pull
```

`infra:bootstrap` applies only the bootstrap stack. `infra:fleet` applies the
global fleet, including `cloudflare_r2_bucket.shared_data` (`<namespace>-shared`),
and publishes its credentials to the shared secrets environment. Refresh the
local secrets cache afterwards, then restart the managed local stack with
`--keep-data` so its API processes receive the new bindings. Running bootstrap again cannot create a
resource declared only in fleet.

| Resource | Why |
| --- | --- |
| Infisical environment per env file, plus a live import of `shared` | That environment's secrets, with the shared ones visible through the import. A local copy of a shared name would shadow the import. |
| Shared reference-data bucket and scoped S3 token | The [shared-data configuration](libs/infra-shared-ts/tofu/stacks/fleet/shared-data.tf) retains the Lichess source independently of environment teardown. |

Synthetic users run only in local development and automated tests; nothing hosts them.

### Each environment (foundation, then edge)

Production is `<namespace>-production`, the only deployed environment. `envs/dev.tfvars.json` declares only the non-production `dev` secrets environment that local development and Verify read; nothing deploys or probes it.

| Resource | Why |
| --- | --- |
| R2 bucket `<namespace>-<suffix>` and a bucket-scoped S3 token | Blobs: uploads, the TTS audio cache. Endpoint `https://<account>.r2.cloudflarestorage.com`, region `auto`. The Worker prefixes every key with `<namespace>/` before any sub prefix. |
| Grafana write policy and token; read policy and token | Workers ingest three signals on the write token. `bun obs` queries traces on the read token. A separate scoped service account manages dashboards and alerts while the Grafana instance is active. An archived instance is left alone, because creating that account waits on an instance health URL that answers 404. One environment rotates without touching the other. Release requires active hosted traces; an archived Grafana instance may still have active Tempo. Deleted or unknown stack states fail closed. |
| Generated secrets `AUTH_SECRET`, `SYNTHETIC_MONITOR_TOKEN` | Session signing and signed-in health journeys. A value already in the store wins, so an apply does not rotate them. A committed placeholder is replaced. |
| Derived secrets | Connection facts of the resources in this table: `DATABASE_URL`, `HYPERDRIVE_ID`, `API_URL`, `VITE_API_URL`, `S3_*`, `OBSERVABILITY_COLLECTOR_*`, `OBS_TEMPO_*`, `OBS_READONLY_DATABASE_URL`. Rewritten when the producer changes. The name lists are `stacks/foundation/secrets.json`. The names the app requires are `libs/secrets-server-ts/src/registry.ts`. `bun health` checks each required secret live. |
| Postgres database `<namespace>-<suffix>-pg`, branch `main` | System of record for that environment. Creating the branch creates the database. It starts empty; `@libs/runtime#migrate` reconciles the schema. Environments do not share rows. The branch is single-node `PS-DEV` (one node, no replicas). Production's branch is deletion-protected and `prevent_destroy`. The previous Neki database keeps its old name and its rows. |
| Role `migrate`, inherits `postgres` | DDL. This is `DATABASE_URL`, used by migrate and the Postgres provider. |
| Role `app`, inherits `pg_read_all_data` and `pg_write_all_data` | The API's rows. Table changes stay on `migrate`. |
| Role `obs_read`, inherits `pg_read_all_data` and `pg_monitor` | `bun obs`, via `OBS_READONLY_DATABASE_URL`. The login PlanetScale issues may carry a suffix; `pg_read_all_data` still covers `SELECT`. |
| Hyperdrive `<namespace>-db-<suffix>` | Workers have no connection pool. Hyperdrive pools the app role. Query cache is off, so a sync read sees its own write. The Worker opens `env.HYPERDRIVE.connectionString`. |
| `pg_stat_statements` | Slow-query statistics for `bun obs`. PlanetScale enables it on the branch. |
| Product custom domains | The apex, `www` and API hostnames route to the product Worker, and so does `auth.<domain>`, the Google OAuth callback (env-file `hosts.auth`). Administration is the product app's `/admin/*` pages and its API's `/api/admin/*` routes, so it has no hostname of its own. Infra attaches each hostname to the Worker, which already exists. |

### Shipped beside OpenTofu

| Thing | Why it is not a resource here |
| --- | --- |
| Application Worker (env-file `worker.name`: `<namespace>-prod`) | `wrangler versions upload`, then `wrangler versions deploy <id>@100%`, then a smoke check of `/api/health` that redeploys the previous version on failure (`libs/infra-server-ts/src/worker-release.ts`). One version carries client assets, API, schedules and the room Durable Object class, so they switch together; API paths run the Worker first, static assets bypass compute. A version adding a Durable Object migration ships with `wrangler deploy` instead, because Cloudflare applies migrations only there. Existing room namespaces transfer before superseded Workers retire, after edge cutover. Conflicting namespaces fail closed unless the env file pins both IDs in `worker.room_namespace_resolution`: rename the destination to read-only `RoomStorageArchive`, then transfer the source into the active room class. Release verifies both IDs survive; subsequent deployments retain the archive. Worker retirement refuses scripts still owning storage or hostnames. The client build and API/broker/web/OAuth bindings derive from the env file; copied secrets cannot override deployed endpoint bindings. Hostnames stay on the edge stack. One Durable Object is one live topic; Cloudflare places it. |
| Deployment admin roster | After schema reconciliation and before the product Worker deploys, Release (`@apps/product-api-ts#publish:permission-policy`) publishes the permission policy with the staff accounts from the environment’s `worker.admin_account_ids`. The product Worker also reads them as `ADMIN_ACCOUNT_IDS`, and every `/api/admin/*` request is decided by `@libs/permissions` against that roster. |
| Postgres schema | `@libs/runtime#migrate` reconciles it. A new database starts empty. |
| Initial chess puzzle catalog | `@libs/chess-puzzle-server-ts#initialize:catalog`, after schema reconciliation and before the app deploy. A table that has never held puzzles receives the validated committed load file; existing catalogs and tombstones are preserved. Further additions use the team's puzzle-management flow. |
| Billing catalog (products, prices, webhook endpoints) | `@libs/billing#billing:sync`. The offer is product data the code reads. Paddle has no OpenTofu provider. |

### A person holds these

OpenTofu looks them up. It does not create them.

| Thing | Why a person holds it |
| --- | --- |
| Cloudflare zone `<domain>` | DNS for every hostname above. |
| PlanetScale organization (`external.planetscaleOrganization`) | The account the databases are created in. The slug is configuration. |
| Shared secrets, seeded once with `bun run secrets:seed` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `GITHUB_ADMIN_TOKEN`, `GRAFANA_CLOUD_API_TOKEN`, `PLANETSCALE_SERVICE_TOKEN_ID`, `PLANETSCALE_SERVICE_TOKEN`, `TOFU_STATE_PASSPHRASE`, `TURBO_TOKEN`, `ELEVEN_LABS_API_KEY`, `WEB_CLIENT_GOOGLE_CLIENT_ID`, `WEB_CLIENT_GOOGLE_CLIENT_SECRET`. Unknown keys in the store are left alone. |
| The Google OAuth client | One redirect, `https://auth.<domain>/api/auth/callback/google`: production's env-file `hosts.auth`, a custom domain on the product Worker. Other environments call back their own API host and are not registered. Google's console has no API. |

### Data stays

An environment rebuilds from its env file. `prevent_destroy` covers the state bucket, the Grafana stack, the repository, the shared secrets environment, production's Postgres branch. `libs/infra-shared-ts/policy/stateful.rego` allow-lists what an ordinary apply may delete: credentials, DNS, routing, connection config, and derived secrets. Postgres branches and roles stay protected, except the restore drill's disposable copy (below). A plan that deletes most of a type in production is refused. To stop managing a stateful resource, use `removed { lifecycle { destroy = false } }`. A `removed` block cannot name one instance of a `for_each`, so a generated secret retired on purpose is listed in the policy's `retired` set. The previous Neki branch and roles are forgotten with `destroy = false` and stay listed there so a plan that still deletes one instance is allowed. Their rows stay on the old database. Drop each entry once every environment has applied without it. Before every apply, encrypted state is copied to `backups/<stack>/<env>/<timestamp>.tfstate`; the fleet stack's [lifecycle rule](libs/infra-shared-ts/tofu/stacks/fleet/state-backups.tf) deletes backups after 14 days.

On a full foundation apply or preview, when Grafana archives its instance, OpenTofu first plans a targeted, state-only retirement of the instance's views and service-account credentials. Only `forget` actions at those addresses are allowed; the normal plan policy and encrypted state backup still run. Remote dashboards and credentials are preserved. This retirement alone skips managed-resource refresh because archived instances cannot answer it; the subsequent full plan refreshes the whole foundation. A read-only preview reports the retirement first, since the full plan needs its state applied. Only an archived instance retires: its plan only forgets, while an active one also creates. Grafana refuses to create the kept account and views a second time, so when the instance is active again a full foundation apply adopts them. The state-only Grafana plan decides the restore before any refreshed plan, because refreshing a view needs a token that can read it. Views that Grafana created but could not read back (left tainted) are untainted rather than recreated. A missing views service account gets an account pass (`grafana_restore = "account"`), which imports the kept account by name (or creates it when Grafana kept none) and gives it a fresh token. Views missing from state get a views pass (`"views"`), which imports whichever of them Grafana kept (`grafana_adopt`) (`stacks/foundation/observability-views.tf`, `libs/infra-server-ts/scripts/grafana-restore.ts`). The views account is an Admin: Grafana 13 grants a folder created through the API only to the Admin role, so an Editor account cannot read the folders it creates.

AWS is retired: live updates run on the Worker's pub/sub hub, and no stack declares an AWS resource or provider. OpenTofu forgot, never deleted, the GitHub Actions OIDC provider and the deploy and health roles it managed there. The owner deletes those roles and the OIDC provider, or closes the AWS account, in the AWS console.

A stack's `retired-*.tf` files hold retirements whose provider may no longer answer a refresh: `removed` blocks, and the `moved` blocks that carry one `for_each` instance to an address a `removed` block can name. A refreshed plan reads every object still in state, so before its ordinary plan `tofu.ts` plans those addresses alone without refresh (`libs/infra-server-ts/scripts/retirement.ts`). That plan may only forget, or delete what the plan policy allows; it is backed up and applied first. A read-only plan or drift that finds retirements pending stops there.

PlanetScale backs every branch up on its default schedule (every 12 hours, kept for 2 days); no backup policy is declared. Health's `specs/runtime/data-copies.feature` asks PlanetScale's API, with the shared service token, for production's successful backups and fails when none started in the last 26 hours (`libs/infra-shared-ts/src/planetscale-backups.ts`). Twice a week Infra's `infra-restore-drill` job proves the newest one comes back: it applies `stacks/restore-drill` (one `PS_DEV_AWS_ARM` branch `restore-drill` restored from that backup, not deletion-protected, and a read-only role), waits for PlanetScale to report it ready, and `libs/infra-server-ts/scripts/restore-drill.ts` reads the copy and production (`OBS_READONLY_DATABASE_URL`). The copy passes when it has tables, every table it has is one production has (migrations are expand-only), it has the core tables (`auth_users`, `profile`, `spaces`, `chess_puzzles`), none of them is empty where production held rows created before the backup started, and none has more rows than production (domain rows are soft-delete only). The job then always applies the stack again with `copy` off, which removes the copy, and records one `synthetic.check.result` sample with check `runtime.restoring-a-copy`. The policy lets only that stack's plans (`input.restore_drill`, set by `tofu.ts`) delete only its own branch and role; production's branch stays undeletable. Health does not check the drill stack for drift: it holds no copy between drills.

Fleet manages the shared-data bucket, token, secrets and version records at their original addresses. Their former retirement blocks are removed when ownership returns to the fleet configuration; the bucket remains protected from destruction.
The one-time `global_imports.shared_data` flag adopts the bucket, token and five
write-only secrets forgotten by the earlier deployment. Imported tokens retain
their matching saved S3 credential; missing or mismatched credentials fail the
plan. Clear the flag after adoption; fresh installations leave it false.

No workflow or script tears an environment down. Deleting an env file deletes nothing: the plan policy refuses to delete its secrets environment, bucket or database.

Two workflows change production:

```text
Release  (deploy.yml, every push to main)
  build (Turbo, cached) -> wrangler versions upload (no traffic yet)
     || release-data (serialized, skipped when a newer commit claimed it):
        migrate schema (expand-only) -> puzzle catalog, permission policy, billing offer
  -> promote: deploy <id>@100% only if ahead of the live commit -> cron schedules -> smoke-check
     https://<apex>/api/health and https://api.<domain>/api/health
     -> on failure: wrangler versions deploy <previous>@100%, and fail
     || migrate indexes (workload autoidx; speed only, never blocks traffic)
  rollback dispatch: one Cloudflare API call, <id>@100%; no install, no build

Infra    (infra.yml, pushes touching tofu/** or the plan policy, or dispatch)
  repository policy + alerting   fleet: shared secrets -> fleet stack
  -> production: foundation -> edge

Infra    (infra.yml, Mondays and Thursdays, or dispatch with restore-drill)
  restore drill only: restore-drill stack (copy on) -> check the copy -> remove it
  (always) -> record runtime.restoring-a-copy
```

Verify PR is the only gate: Release does not verify the commit again. Its job summary names the released and previous Worker versions. Roll back with `gh workflow run deploy.yml -f rollback=true` (the newest earlier version that no rollback moved away from, so a second rollback never returns to a failed version) or `-f version_id=<id>`. The rollback job checks out `libs/infra-server-ts/scripts/rollback.ts`, its dependency-free helpers, and the env file, installs only Node, and changes traffic with one Cloudflare API call before checking both hosts, so it works when `main` cannot build; it has its own concurrency group, so it never waits behind a release. A promotion that finds production moved during its run, or a live commit that is newer than its own, refuses to switch traffic. Application release and rollback entrypoints require the main-only Release workflow; direct local execution is refused. A rollback cannot cross a release that added a Durable Object migration (Cloudflare refuses it); keep those migrations additive and rare. Migrations are expand-only, so an earlier version runs against the newer schema. Infra and Release run independently: a change that needs a new resource before code uses it lands the resource first.

Read-only `plan` and `drift` run with `-lock=false` so a hard-killed Health runner cannot abandon remote state. Apply and destroy still take the lock. If a completed runner nevertheless leaves an OpenTofu bootstrap or foundation lock, first confirm that no matching operation is active. Dispatch Infra with `abandoned-bootstrap-lock` or `abandoned-foundation-lock` set to the exact UUID in the lock error. The recovery calls `tofu force-unlock` for that UUID before applying; it never disables locking or changes infrastructure. Timed-out read commands receive `SIGINT` so OpenTofu can release its lock.

`bun deploy` ships `main` only. Do not `tofu apply` from a laptop against production. Non-deploy commands cannot reach production Postgres (`@libs/db/public/database-url-policy`). `bun run db:wipe:dev` refuses `ALLOW_PRODUCTION_DATABASE_URL=1`.

## Laptop

Workspace setup, ADE settings, isolation, platform limits and validation:
[development environments](libs/tools-harness-ts/workspace/DEVELOPMENT_ENVIRONMENTS.md).

Agent and workspace environment setup is documented in [`docs/AGENT_ENVIRONMENTS.md`](docs/AGENT_ENVIRONMENTS.md).

`./libs/tools-harness-ts/workspace/run.sh` is the one-stop workspace launcher used by the Run pane. It installs mise when missing, prepares only the pinned Bun and Node runtimes needed by the local stack, and loads their environment before installing app dependencies. External sign-ins stay in the explicit `./libs/tools-harness-ts/workspace/bootstrap.sh` command. The first launch also prepares local files; later launches reuse them. If preparation fails, the Logs URL points to the cause. The next launch retries preparation.

`bun run secrets:login` signs into a named Infisical profile derived from the
configured endpoint and project UUID, then binds the current checkout to it.
Every secrets command explicitly selects that profile, so all worktrees of this
project reuse its session and other projects can stay signed in concurrently.
Credentials remain in Infisical's local credential store; each checkout pulls
its own secrets cache. No command switches the machine's default profile.
For a worktree or agent process needing a different account, set
`SECRETS_PROFILE=<profile-name>` for both login and subsequent commands.
An inherited `INFISICAL_PROFILE` never overrides the project's choice.
CI continues to use its injected token without a user profile.

`bun run dev` (alias `bun run stack`) runs one supervised boot per checkout. Repeating the command reuses the live boot. A boot is live while its supervisor and the processes that launched it are alive; once its launcher is gone the supervisor stops it, and a start that still finds it collects it and boots in its place. The boot is one Turborepo run, `@apps/product-ts#dev`, with a persistent task per process. The terminal prints three labeled URLs, Logs, Storybook and Product, once each as they become available. URLs remain visible and copyable in every terminal. Workspace setup diagnostics and each task's output stream to `.cache/localhost-stack/dev.log` (`tail -f` it to debug). The tasks: `dev:postgres` (Mockingbird Postgres, migrated and seeded), `dev:s3`, `dev:openai`, `dev:observability`, `dev:idp` (simulated Google and Apple), `dev:billing` (simulated Stripe), `dev:server` (N API nodes behind the balancer), `dev:population` (Synthetic Population Workers), `dev:web` (the product web app: `/`, `/simulator`) and `@pkgs/ui-root-harness-ts#dev:storybook` (Storybook on `http://localhost:6006`, sharing the boot supervisor). `dev:prepare` plans every port first; each service publishes itself under `.cache/localhost-stack/<instance>/services/` when it can serve, and its dependents wait for that. Ports are OS-assigned on the first boot, reused on later boots, and published to `.cache/localhost-stack/<instance>.json` once the whole stack is up. Processes that run side by side are Turborepo tasks: add a task, not a process runner. `source libs/tools-harness-ts/workspace/port.sh` before a sidecar. The local wrangler API (`8788`) is machine-wide; one workspace binds it at a time.

`bun run own -- <command> [arguments]` runs other long-lived tools through the same supervisor, including Node, Expo, JVM, browser, and media workers. Agent-launched long-lived commands use `bun dev`, `bun dev:client`, or this entry point.

`bun run gc` collects abandoned boots for this checkout, preserving live ones. `bun run stop` (also `bun run kill`) intentionally stops all its boots. Ownership records live in `.cache/dev-owner/`: boot identities, per-PID ledgers, listen-port claims, resource records, the admission lock, and `gc.log`. A stopping boot records what it signalled in `gc.log` and never writes to its launch terminal, which may no longer be read. Launch gates stamp `DEV_OWNER_ROOT` and `DEV_OWNER_BOOT` and record service and Node/Bun worker leaders before execution. An independent watchdog and GC collect stamped descendants, including separate sessions after supervisor death. Cleanup compares process birth identities and refuses foreign checkout stamps; it never kills by a machine-wide name or port.

Run initializes the local population controller with one synthetic opponent per worker
(default one), then starts workers that sign in and use the normal space and registered-game
matchmaking controls. Synthetic users sign in with an emailed link that is never
sent: the API keeps it in an internal inbox only their worker can read, in every
environment ([worker](apps/synthetic-population-worker-ts/README.md)). People only
ever see Google and Apple. `--synthetic-population-workers 3` starts three; `0` disables
them for isolated scenarios. The committed puzzle pool supplies 2,000 puzzles. Stack spec suites default to no background population workers so fixtures own their participants; an explicit worker count still overrides that test default.
Child processes inherit only process plumbing, with service bindings supplied by
the stack. Local data is fresh
unless a named instance is reused with `--keep-data`.

`bun run --filter @apps/product-ts test:stack specs/profile/apple-sign-in.feature`
boots the same services for automated browser scenarios. Feature paths select their
owning suite. The suite runs asynchronously so emulator listeners continue serving
requests while its child process runs.

Migration status and outstanding Mockingbird service/compatibility gaps are tracked in [`libs/tools-harness-ts/MOCKINGBIRD_MIGRATION.md`](libs/tools-harness-ts/MOCKINGBIRD_MIGRATION.md).

```bash
bun run dev                         # 2 API nodes
bun run dev --api-nodes 4
bun run dev --instance alpha        # named data dir
bun run dev --web-port 5264         # workspace run script pins this
bun run dev --no-s3
bun run kill                        # stop the stack
bun run db:migrate                  # migrate DATABASE_URL
bun run psql                        # local Postgres shell
```

Simulated Google starts as `alice@gmail.com` through `fred@gmail.com`. Apple starts as `alice@icloud.com`, `bob@icloud.com`, `chris@gmail.com` (the same person as Google's chris, so linking can be exercised), and `dan@icloud.com`, and offers Hide My Email. No passwords: the chooser lists the accounts. Apple is mock-only: enabled by all five `APPLE_*` bindings, refused when `SECRETS_ENV=prd`.

Both local choosers also list **Admin One** (`admin@gmail.com`) and **Admin Two** (`admin2@gmail.com`). Stack startup seeds their linked app accounts and includes their account IDs in the local admin roster. The catalogue loader lives at `/admin/puzzles` in the product app. These fixtures are confined to the loopback stack.

Shared reference data lives in the global fleet's R2 bucket, `<namespace>-shared`, protected by `prevent_destroy`. Its bucket-scoped S3 credentials are managed once by OpenTofu and imported through the shared secrets environment. Local APIs and automated stack checks use their disposable local store, without loading deployed `SHARED_DATA_*` credentials. Environment teardown never empties the shared bucket.

The puzzle loader stores a game's first puzzle file (chess's is a Lichess file) as bounded CSV parts and publishes its manifest only after every part is present. Every environment imports from that manifest by default, pinning the source version for its job. Finished, stopped and failed imports retain the source. Catalog rows, progress and other application objects stay in their own environment's database and bucket. See [the saved-file contract](specs/games/puzzle-file-reuse.feature).

`--idp-state` is `memory` (default, forgotten on exit), `instance` (survives a restart when `--keep-data` is set), or `path` (never deleted by stack cleanup). Signing keys are not persisted, so a restarted provider invalidates ID tokens it already issued. API sessions already issued stay valid. Local Stripe (`BILLING_PROVIDER=stripe`) is reconciled by `billing:sync` at boot. Pay with `4242 4242 4242 4242`. State is `<instance>/billing.sqlite`. `[stack] ready` means every API node answered a real request. `/api/health` can pass while the worker is in `api misconfigured`.

`@apps/product-client-ts` setup writes local `VITE_*` values and refuses the production API unless `VITE_ALLOW_PRODUCTION_API_URL=1`. `bunx turbo run pwa:generate --filter=@apps/product-client-ts` regenerates the configured web artwork and manifest (see [branding](docs/BRANDING.md)). `bun run build` there runs Vite, then Workbox writes `dist/sw.js`. A stuck cache is cleared at `/unregister.html`, or by Clear local data & reload. Optional bundle treemap: `ANALYZE=1 bun run --filter @apps/product-client-ts build`.

`bun run dev` is for building. A green `bun verify` is the release decision. Looking at the app is not evidence. If a behavior cannot be reached by a verification, change the product until one can.

The opening carries only what the first screen needs; everything else loads right after the app is on screen, before a person reaches it. The opening is the Spaces lobby, the tab roots, Search, Settings and Sound. The opening document paints only the app's canvas; the app stays hidden until its first route has settled and its fonts have loaded, then appears in one frame, so no interim layout is ever drawn. Everything else is deferred through one of two declarations: `deferredModule(() => import(…))` (`@pkgs/async-root-shared-ts/deferred`) for code and data, and `deferredComponent(() => import(…), 'Name')` (`@pkgs/async-root-client-ts/deferred-component`) for a screen or a game's board, editor or player. Declaring one registers it, and the shell runs `prefetchDeferred` with every sub's `prefetch` (`SubClient`) once the opening has been replaced, so navigation and interactions do not wait in practice. Whatever is reached earlier loads on demand: a deferred screen shows the route's loading state until its code arrives, and a failed load reaches the crash recovery (Try again reloads it, Reload app reopens the page). What is deferred: every route screen outside the opening; the game choice's shared screens (`GameMenu`, puzzle session effects) and each game's boards, editors, players and lessons' boards, while the game registries keep the names, tiles and rules the lobby and local mutations need synchronously; the word list (`word-tiles-lexicon-enable-data`), which games already load before play; and the local sync engine with its SQL capture (`node-sql-parser`), which starts loading when the engine pool is created, in parallel with the database it opens, and is awaited before the first engine and the first mutation. Avatar art loads per style through `@dicebear/collection/async`; a face is its empty circle until its style's art arrives. Server code that runs game rules in mutations stays synchronous; only client parts are split. The startup entry retains its error boundary around the initial graph load, and `index.html` preloads that graph alongside it (`preloadDynamicEntry`) so the two never load one after the other. The opening's static graph ships as one `opening` chunk and the startup script's as one `startup` chunk (`openingChunks`), so the page fetches a handful of files instead of the many small shared chunks automatic splitting would leave once the rest is deferred. Only the first route's settled render and its fonts gate the reveal; SQLite opens asynchronously through its broker as soon as an identity is bound; database readiness is not code lazy loading. The harness is not application code: it is a site of its own (`@apps/harness-ts`), and nothing of it ships in the app. Boot-path modules import the narrowest build of a dependency (`node-sql-parser/build/postgresql`, not the all-dialect package root). No third-party `<script src>` in `index.html` unless `INDEX_HTML_SCRIPT_ALLOWLIST` names it. Prefer the system font stack (0 KB). An added `@font-face` uses `font-display: swap` or `optional`. Production assets are Workers on `www.<domain>`; the edge picks brotli, then gzip. There is no bundle-size budget. The critical-path gate (`apps/product-client-ts/scripts/client-critical-path-imports.ts`) walks the opening's static imports from `main.tsx`: it refuses any `import()` there that is not the whole loader of a `deferredModule` / `deferredComponent`, the all-styles avatar root, and harness modules.

## Correctness machinery

Time, timers, ids, randomness, HTTP, and filesystem content are injected. Product code (`apps/`, `libs/`, `pkgs/`, scripts) does not call `Date.now`, zero-arg `new Date()`, `performance.now`, `setTimeout`, `setInterval`, `fetch`, `crypto.randomUUID`, `Math.random`, or `crypto.getRandomValues`. Composition roots (`createClient`, `createServer`, `createRoomServer`, `createHarness`) unpack ports. Solid reads them from context (`useClock`, `useTimers`, `useHttpClient`, `useCreateId`). Wall adapters live in contract tests or in files that declare what they read with `// @io-wall-ok <capabilities>` ([`docs/DETERMINISM.md`](docs/DETERMINISM.md)). SQL does not mint time or ids (`now()`, `gen_random_uuid()`, and the rest are rejected). `Session` is harness-only. Libraries require the ports. An optional `io?` in shared game or domain code is rejected. File content goes through `@pkgs/object-store` (`sidecar` for blobs, `tree` for path-keyed trees). Process spawn, chmod, and path roots stay on `@pkgs/os`. Same seed produces the same path, bit for bit.

Every outbound HTTP response must be read to EOF, canceled, or forwarded to its caller. `HttpResponseScope` rejects unread bodies, partial stream reads, unconsumed clones and unfinished requests at the invocation boundary. The harness checks injected server HTTP; standard API Worker deployments check request and scheduled work; the localhost API also wraps wall fetches, including Room bindings. Local invocation helpers join `waitUntil` work before checking ownership and propagate rejections. Standard Workers return the foreground response without waiting for background work; a platform `waitUntil` completion joins that work and checks ownership, so later failures remain observable. Requests without background work finish their scope before replying. Production delegates background work to the platform. Worker span and log processors keep records in memory until the invocation explicitly flushes in `waitUntil`: ending a span or filling a log batch opens no collector connections and starts no timer. Each flush acknowledges its own batch without joining another invocation's I/O. Worker telemetry uses injected JSON OTLP exporters with a 64 KiB acknowledgement limit and a five-second virtualizable deadline; HTTP and partial-record rejections fail export rather than silently passing.

Shared game, domain, and sync code also avoids: IEEE floats in room event payloads (integers or strings; Glicko may float and then `Math.round` before it is stored); unsorted `Object.keys` for a hash, a serialization, or a turn order (`hashRoomState` / `canonicalJson`, or a `Map`); `localeCompare`, `Intl`, and `toLocaleString` (compare code units); `Promise.race` or microtask order as a durable winner (use injected timers); branching on `WeakRef`, `FinalizationRegistry`, or GC. Every `RoomModule` has `hash(state)`; `defineRoomModule` supplies canonical hashing unless the definition overrides it. Social merge is server-arrival last-write-wins, not a CRDT. A new merge rule names its tie-break.

Specs are the definition of done. A rewrite that passes `specs/` is the same product. Kinds required by `specs/conformance.yaml`: behavior, decisions, dynamics, structure, objectives, accessibility. `UNKNOWN`, skipped, not run, manual, or stale evidence fails the release. Manual QA does not satisfy a gate.

Tests are black-box against package `exports`, live in `tests/`, and run with `bun test` in-process on virtual time. Only `*.contract.test.ts` may touch the wall, and those boot their own Postgres and S3 sidecars. Spec steps are thin wrappers over a package's `./harness` actions and reads. No skipped, `.only`, `.todo`, `.if`, `.failing`, `--pass-with-no-tests`, or retries. A verdict never branches on `CI`.

New behavior is a property or a model. `assertProperty` from `@pkgs/property-shared-ts` is the only entry: seed `FC_SEED` default `424242`, runs `PBT_NUM_RUNS` default `40`. Raw `fc.assert`, `fc.check`, `fc.sample`, and `fc.statistics` are banned. Name the file `<topic>.property.test.ts`. A fingerprint binding replays its longest trace twice in fresh worlds and the hashes must match. `bun run test:pbt:random` hunts past the pin; whatever it finds is pinned before it is fixed. Product dynamics are a Quint model in `specs/<domain>/`, not a random walk in a test. A bug pins the shrunk input with `// regression: <bug-id>` (or `@regression:<bug-id>` on a scenario) and its own file `libs/tools-harness-ts/goal/known-bugs/<bug-id>.json`. That guard is an example, never a property file. A decided number, wire shape, or migration output is also an example. An example that a property fully covers, and that is neither a bug nor a decided value, is deleted.

Notifications (webhooks, callbacks, pushes, timers, lifecycle events) are hints; every durable obligation lives in an authoritative record with a reconciler. Per-workflow mechanisms, gaps and the entitlement policy: [notification independence](docs/NOTIFICATION_INDEPENDENCE.md).

Gates that enforce this: `behavior-tests.ts`, `no-skipped-tests.grit`, `no-unpinned-property.grit`, `test-scripts.ts`, `tc-scope.ts`, `@libs/tools-harness-ts#ci:goals`, `verify-worker-bundle.ts`, `verify-worker-retirement.ts`, `no-ci-verdict.grit`, `no-bare-io.grit`, `verify-budget.ts`. Local `bun verify` and `bun verify-nightly` set `VERIFY_TIME_LIMITS=off`: the full run, executed tasks and model solvers may finish without computation time cutoffs. All assertions, proof bounds, model properties and product timing rules remain enabled. Cancellation still stops the owned process tree. The limit mode participates in every task's cache key, so unlimited local results cannot satisfy a bounded CI run. Set `VERIFY_TIME_LIMITS=on` to run locally with the bounded allowances: 10 min for the whole run and 300 s per task. A Verify shard stays 20 min; CI doubles per-task allowances. Release has no run deadline: its job timeout is the only limit. A task budget is raised only after the task is made faster, with the measurement in the commit body. The nightly profile widens bounded allowances in `verify-profile.ts` (a task four times, a shard 38 min, each nightly suite runner 38 min, no Verify Nightly job over 45 min). `VERIFY_DEADLINE_SECONDS` overrides one bounded run.

Continuous integration and delivery must satisfy the [mandatory delivery practices](docs/CD_PRACTICES.md) without exceptions. [CI stage policy](docs/CI_STAGE_POLICY.md) records the current checks, cache trust, and failure ownership. The audit identifies the missing pre-production evidence. Current commands:

| Command | Question |
| --- | --- |
| `bun verify` | Complete deterministic local verification at release depth. Hosted PR CI selects the smaller safety gate from this catalog. Keeps no test report. |
| `bun verify-nightly` | Comprehensive verification and exploration: the same tasks at the nightly depth plus the nightly suites. `bun verify-nightly <group>` runs one group (`gate`, `random`, `browser`, `visual`, `coverage`, `performance`). Verify Nightly runs it on `main` every night and owns the retained evidence. |
| `bun health` | Dispatch Health. Local forms are `bun health:local` and `bun health:prd`. |
| `bun deploy` | Release `main` by hand, as the push to main does. The workflow uses `bun deploy:local` internally; it refuses direct local deployment. Roll back with `gh workflow run deploy.yml -f rollback=true [-f version_id=<id>]`. |

Every Turbo run, local and CI, shares one remote cache: Vercel Remote Cache, team `crvougas-projects` (`remoteCache` in `turbo.json`). On a laptop, `turbo login` once per machine is enough: every checkout and worktree of this repo then reads and writes it, and their local caches are shared too (Turbo's shared worktree cache). In CI, `.github/actions/setup` runs the frozen install before injecting secrets. Generation uses a separate GitHub cache; subsequent verification uses the remote cache. `TURBO_TOKEN` is a Vercel access token for that team; without it a local run uses its local cache only, and CI and deploy refuse to start. `bun run secrets:turbo-token` creates one with the Vercel CLI, writes it to Infisical, revokes the one it replaces, refreshes the local secrets cache and runs `turbo login`; rerun it to rotate the token. A CLI signed in with "Sign in with Vercel" cannot create tokens: create one at https://vercel.com/account/tokens scoped to the team and pipe it in with `--stdin`. `bun run check:turborepo-remote-caching` checks the whole setup under the injected secrets: the token, no env `TURBO_TEAM` / `TURBO_API` overriding `turbo.json`, a write and read back on the remote cache, and a `turbo` dry run that must not report the remote cache disabled.

The capacity contract for a pull-request verification (under five minutes, and under three minutes for a leaf package) is [docs/CI_REQUIREMENTS.md](docs/CI_REQUIREMENTS.md).

Local verifications share one admission slot per user on the machine, held from before snapshot preparation through diagnostics archival. A waiting invocation prints its queue status and sleeps without preparing files or running verifications. Admission uses an OS-backed SQLite lock at `~/.cache/<namespace>/local-verify.sqlite`, independent of worktree paths and `TMPDIR`; closed connections and dead workers release it without stale PID files. A lightweight launcher supervises the worker over IPC, so a launcher exit cancels active verification processes before the worker releases admission. Local defaults are one task, one model solver, one concurrent product/Quint test case and one cache transfer/decompression worker. `TURBO_CONCURRENCY`, `MODEL_VERIFY_CONCURRENCY`, `VERIFY_SOLVER_SLOTS`, `VERIFY_TEST_CONCURRENCY` and `VERIFY_CACHE_CONCURRENCY` explicitly tune those concurrency limits; raising them increases peak memory. Interrupted invocations retain passing task artifacts for the next invocation.

`bun verify` and `bun verify-nightly` run their package-owned Turbo tasks on this machine in a private temporary snapshot of the current files (including uncommitted edits) and private copies of installed dependencies, including native library links created during installation. Each invocation owns its Git metadata, generated files, task outputs, caches, logs and evidence; after exit, inputs, logs and reports remain in the printed compressed diagnostics archive while disposable working files are released. Runs atomically publish complete task artifacts with summary-confirmed passing verdicts to `.cache/verify-artifacts`; later invocations copy them into their private cache, so warm verifications reuse results without sharing writable cache files. They publish nothing and never restore outputs into the working checkout. Turbo hashes each package task against its declared package files and external inputs; contract fixtures use private local sidecars. Four things are hashed into every task at once: `mise.toml`, `tsconfig.base.json` (compiler options only: the import aliases live in `tsconfig.paths.json`, which no task hashes, so adding or renaming a package does not miss the corpus), the root manifest's external dependencies, and any workspace package the root manifest depends on. The root `package.json` therefore depends on no workspace package (`verify-cache-keys.test.ts`): a package it listed would rerun the whole corpus on each of its edits. The plan prints these as `repo-wide hash inputs`, so a run that misses everything shows which one moved. The Synthetic Population Worker test hashes its local tool package. The planner fetches current registry advisory evidence on every run; the pure vulnerability gate caches against that normalized snapshot and the lockfile. Advisory changes invalidate the security result even when repository inputs stay the same. A pull request and Verify Nightly enforce the verdict; Release does not run it, so an advisory published after a pull request cleared its code never blocks a deploy. `lint` is naming, Biome (import boundaries and size caps), oxlint for Solid, package boundaries. Known-bug regressions are one task, `@libs/tools-harness-ts#ci:goals`: it reads every proof the register names, so a new known bug reruns that task and no package's lint. Typecheck is `tsc --noEmit -p tsconfig.tc.json` per package. Format with `bun fmt`. Swift packages are reference-only for now: default verification, lint and formatting exclude native toolchains on every host; explicit native commands remain available ([polyglot guide](docs/POLYGLOT.md)).

Verify PR runs a single required job, `verify:end`. Nightly uses `verify-full.yml` for sharding. The [CI stage policy](docs/CI_STAGE_POLICY.md) defines the PR and Nightly selections. Identical task inputs reuse successful cached results. Nightly findings become pinned regressions in the gate pull requests run. A pull request allocates one runner. Its required `verify:end` job runs the portable PR task graph with shared cache lookup and CPU- and memory-bounded concurrency. Full-catalog verification uses three job definitions: `verify:start` plans the shards, `verify:shards (N)` run them, and `verify:end` has the ending word. CI verifies only what runs on Linux, macOS and Windows alike: the native Swift packages and the POSIX-only `test:posix` suites are not checked in CI ([`docs/CI_REQUIREMENTS.md`](docs/CI_REQUIREMENTS.md#runner-operating-systems)). Full-catalog planning asks the remote cache about every task and assigns the misses to duration-balanced shards; the shards and the fan-in consumers `verify:end` runs continue after failures so one red task does not hide the rest. A task that outruns its time budget is killed and fails its shard, but the shard then runs Turbo again over the tasks that can still pass (inside the shard's own deadline), so work that passes reaches the remote cache even in a red run and the next run does not repeat it. Only uncached work starts a runner: the plan packs the misses into as many shards as their measured durations need (sized using task durations and runner setup cost, up to the shard count), records the cached verdicts itself, and hands the workflow a matrix of the shards that have work. A fully cached run is the start and the end; shards with nothing to execute are skipped, and the verdict accepts that only when the plan scheduled none. A solver task (a package's models verification, a part of one, or the product app's proofs) gets a runner to itself, where a proof's deadline has the same 2-core correction as a task's budget; a package whose proofs outlast one runner splits its models verification into `verify:models:<k>` parts (`modelParts` in its `package.json`). Durations are measured, not committed: `verify:end` saves what each task took to the Actions cache and the next plan restores it, falling back to `verify-task-costs.json`, then to the task's own suite, then to its family. `verify:end` reads every shard verdict and writes one summary to the job log and the run page. The `release` profile keeps no test report: no JUnit file and no trace, coverage or run-summary upload. The artifacts that carry the plan, the shard verdicts and build outputs between its jobs live a day at most, and `verify:end` deletes them; a failure is read from the log of the shard the verdict names. Under the `nightly` profile the same job retains the `verify-verdict` artifact (`verdict.md`, `verdict.json`, `verdict.junit.xml`) and the trace artifacts. Each spec part hashes a generated fingerprint of its assigned sources and imported models. The spec gate verifies those fingerprints for freshness against current sources and refuses missing or stale ones. Feature ownership is stable across unrelated edits, while model batches retain their bounded allocation. Cached `prepare:spec` prerequisites draw each model once and distribute immutable traces to all consuming shards; replay depth, invariants, action coverage and regressions are unchanged. Setup caches generation artifacts separately from verification artifacts, and still performs a frozen install and hashes current generation inputs. A newer push cancels its pull request’s superseded run. Full-gate shards share a [repository-wide runner budget](docs/CI_REQUIREMENTS.md#runner-operating-systems). Every job runs on a standard GitHub-hosted runner (`runs-on: ubuntu-24.04`, bash as the shell), with conservative concurrency. The repository is public, so pull-request code is untrusted: each job gets a fresh GitHub-hosted VM that no later job (a deploy) reuses, setup installs dependencies before any secret is in the environment, every third-party action is pinned to a commit SHA, and no checkout keeps the job token.

`@apps/product-ts#test:release-journeys:<k>` (three parts, `--part=<k>/3`; one process running every feature outran its 600 s task budget and killed the shard, and the features are split by scenario count so no part holds the others up) is part of the full gate Verify Nightly runs. Each part builds the production web client with its isolation headers, then discovers every health spec the local environment supports (the journeys, including Game Session, join-link, offline, multiplayer chess and Connect Four, and the Connect Four health check), leaving out only what a `HOST_LIMITS` entry says needs a deployed environment, and runs them in Chrome against an isolated localhost API stack with its telemetry collector enabled. Signed-in journeys use the stack's own monitor credential. Each second person has a separate browser process so opening their device cannot erase the first person's storage. It uses the live journey host rather than the in-process client harness; the full browser spec corpus remains in the nightly browser group. Health workflow dispatch accepts an optional `spec` path to diagnose one live feature; an empty path runs every feature.

The release journeys reach Postgres the way the deployed API does (`--production-database`, `apps/product-ts/scripts/database-link.ts`). Releaseed, every statement is a round trip through Hyperdrive and a pool of `origin_connection_limit` sessions (`libs/infra-shared-ts/tofu/modules/database`) serves every request in transaction mode: a session is held from a request's first statement to the end of its transaction, and a request that waits 15 s for one is refused with `Timed out while waiting for an open slot in the pool`. A laptop's loopback database has neither, so a request that sent two hundred statements passed the gate and starved the pool in Release. The journeys' database now sits behind a wire-protocol link that adds the round trip (`PRODUCTION_DATABASE` in `production-database.ts`), serves the same number of sessions (a test holds the two numbers together) and bills each connection, which is one request: round trips, and round trips inside its longest transaction. A run fails when a request exceeds `REQUEST_BUDGET`, or when the pool refuses one. The counts do not depend on machine speed. `STACK_DATABASE_PROFILE=1 bun run --cwd apps/product-ts scripts/test-release-journeys.ts <feature>` prints every statement of the costliest requests. The API Worker is placed in the cloud region of the database declared in `global.tfvars.json` (`databasePlacement`), where a statement costs a few milliseconds; the link adds 3 ms, because the emulated Postgres already spends more than that per statement on a CI runner and a longer modelled distance would fail the journeys' wall-clock windows for a reason production does not have. What the link decides is deterministic: the pool and the per-request bill.

The release journeys also cross a network (`--edge-latency-ms=50`, `apps/product-ts/scripts/edge-latency.ts`). Loopback answers in microseconds, so a gesture made before the screen takes it, or a command sent before the app has finished its first sync, passed the gate and failed Release's dev health on a real network. The balancer in front of the API now delays every request, response and socket frame by 50 ms each way, in order. The delay is a constant, so what it decides does not depend on machine speed. A journey gesture that a person would repeat (play the move again, wait for the connection notice to clear before finding an opponent) does so; a gesture that cannot be repeated waits for the screen to be ready. A health spec that reads a deployed environment's secrets, addresses or infrastructure is left out of the gate by a named `HOST_LIMITS` entry (`needs: 'deployment'`), so a new health spec runs here unless it says why it cannot. A journey gesture the app can ignore while it settles, such as a chess move on a board that takes no input yet, repeats until the app takes it, as a person would; a live scenario's cleanups run on the activated host page, and a cleanup that fails prints both devices' state.

Live updates run through the same gateway in every world. The release journeys' API instances hold the hub, and the gateway grants each socket only the topics its session may hear (`pubsubTopics`). The client never asks for a topic outside those grants (`@pkgs/pubsub-websocket-shared-ts/topic-grants`), and the hub refuses one if asked. A topic is granted by the sub that owns it.

A green pull request is meant to predict a green Release. Each step of Release, and what proves it first:

| Release runs | Proven first by |
| --- | --- |
| Build the application Worker | The pull request's `tc`, `lint` and affected tests; the same Turbo build, cached. |
| Migrate, then the puzzle catalog, permission policy and billing offer | `verify:schema-evolution` (migrations are expand-only) and the validated load file, both on the emulated Postgres. |
| Upload and deploy the version | `verify:worker-bundle`, `verify:rendered-worker` (wrangler dry-runs the rendered config, placement included) and `verify:worker-retirement`, in Nightly's full gate. |
| Smoke-check `/api/health` | Nothing before Release: it is the deployed Worker answering. A failure rolls back to the previous version. |

Infra applies the stacks separately: `tofu validate`, tflint and the plan policy (`@libs/infra-server-ts#lint`) prove a change first, and each apply refuses a plan the policy denies. Health runs the journeys, the live probes and the placement check (`specs/runtime/serving-people.feature`) against production every day. A provider outage (Grafana, PlanetScale) can still fail Infra or Health whatever the change.

Release (`.github/workflows/deploy.yml`) is the only path to production code: on every push to `main` it ships that exact commit, and by hand through `bun deploy`. Merges start a release: `release-build` builds and uploads a version per commit, concurrently; `release-data` migrates (expand-only) and publishes data one commit at a time, never older after newer; `release-promote` (one at a time, no workspace install) switches 100% of traffic to it only when its commit is ahead of the live version's commit, then smoke checks and rolls back within 30 seconds on failure; pending promotions never replace an active one, and `release-recover` rolls production back after a failed release if it does not answer ok. Index reconcile runs beside promotion. Its job summary records the released and previous version. Infra (`.github/workflows/infra.yml`) applies the OpenTofu stacks when they or the plan policy change on `main`, or on dispatch. Health (`.github/workflows/health.yml`) runs daily and probes production. A scheduled Health check yields to a Release under way, but never two days in a row: its `health:idle` job (`libs/tools-harness-ts/scripts/health-admission.ts`) reads the Release runs and when the last production check ran. A manual Health dispatch always runs. A dropped `push` or `workflow_run` event never leaves an obligation unmet, because Health's `health:reconcile` job compares authoritative state on every run on `main`, after the production check so a Release it requests never overlaps the journeys. `libs/infra-server-ts/scripts/production-catch-up.ts` reads the live version's commit from the Cloudflare deployment history. When that commit is behind the head of `main`, it requests one Release of `main`, unless a Release is under way, one for that head started in the last 30 minutes, or production was rolled back after that head landed. A rollback is a deployment whose `workers/message` annotation starts with `rollback`; both the `rollback` dispatch and automatic recovery write one. The next commit merged after a rollback releases forward as usual. `libs/tools-harness-ts/scripts/ci-run-sweep.ts` files a `ci-failure` report for the newest finished run on `main` of Release, Infra, Verify Nightly, Health and CI Watchdog when that run is red (cancelled included) and no issue mentions it. It also keeps one issue open while Verify Nightly has not started on `main` for 26 hours. `bun health` git-syncs, including `main`, and dispatches Health. `bun deploy` does not commit: it fast-forwards local `main` and dispatches Release on `origin/main`. Cancelling Release does not undo a migration that already ran; roll the Worker back with `gh workflow run deploy.yml -f rollback=true`. Every Verify workflow gate is a cacheable task owned by its package and runs through Turbo. The required gate is `verify:end`, and the gate's jobs keep the `verify:` prefix wherever it runs. The ruleset on `main` blocks deletion and a force-push. There are no git hooks. Pull requests merge with a merge commit.

Verify Nightly (`.github/workflows/verify-nightly.yml`, `SECRETS_ENV=dev`) runs on the newest `main` every night and by hand. It never gates a merge or a deploy, and it deploys nothing. It is the same tests at another profile, never a second implementation: `verify-profile.ts` selects the tasks, their depth, their budgets and whether reports are kept, and a workflow only names a profile. Its groups run independently, so a red one never hides another:

| Group | What it runs | Evidence kept |
| --- | --- | --- |
| `verify-nightly:gate` | The whole Verify PR task list through the same four jobs, replaying every drawn trace of every Quint model at five times the property runs. Covers every unit, contract and Gherkin spec suite, the model verifications, and the fault, recovery and concurrency scenarios inside them. | `verify-verdict` (JUnit), traces, run summaries, failed reports and model counterexamples (`verify-evidence-*`), and `profile.json` with the depth and the command to run it again. |
| `verify-nightly:random` | `test:pbt:random` (property runs on a fresh seed), `@apps/product-ts#test:fuzz` (determinism fuzz), on four runners: each takes every fourth eligible file (`NIGHTLY_SHARD=<k>/<n>`) under seeds of its own. Determinism replay selects tests that read `HARNESS_SEED`; package suites own fixed examples. | Every seed drawn, the runner's share and the replay command of a failure (`apps/product-ts/.cache/randomized/`), one artifact per runner. |
| `verify-nightly:browser` | `@apps/product-ts#test:stack`: every spec suite in real browsers against a booted localhost stack. The whole suite is about 50 runner-hours, so `apps/product-ts/scripts/stack-shards.ts` divides it into 24-minute partitions from measured rates and a night runs four of them in turn by UTC day: a green night verified those four, not the whole suite, and the verdict says so. Each runner's job summary names its partition and how many nights run them all; rerun one with `-f group=browser -f browser-partition=<n>`. For one journey on the release build, dispatch with `-f group=browser -f browser-journey=specs/journeys/<name>.feature`. | JUnit output, conformance evidence and traces of every scenario, and `apps/product-ts/.cache/stack-shard/shard.json` with each run's expected and measured seconds. The focused journey also retains a screenshot after each passing step. |
| `verify-nightly:visual` | Eight Playwright partitions cover every Storybook story. The two longest partitions start at admission. Shard 7 takes the performance runner first. The random and stack-browser suites release their slots independently for the remaining work. Each `storybook:partition` reuses a passing result for matching build, renderer, test and shard inputs. Shard 1 also runs `storybook:mcp:test`. Use the Storybook diagnostic with a story pattern for fresh captures. | A Turbo run summary for each shard. |
| `verify-nightly:coverage` | `verify:coverage`, `@pkgs/db-indexes-root-shared-ts#mutants` and `@pkgs/sync-engine-harness-ts#mutation-evidence` (scripted mutants the suites must kill), `@pkgs/sync-engine-harness-ts#formal-nightly` and `@libs/billing-harness-ts#formal-nightly` (the larger TLC models). | `lcov.info` and `summary.json`. |
| `verify-nightly:performance` | `@pkgs/room-root-harness-ts#bench`, `@libs/pong-harness-ts#bench`, `@pkgs/sql-root-shared-ts#perf`. | Each benchmark's output; [Pong profile scope](libs/pong-harness-ts/README.md#performance-profile). |

Manual debugging can select a group with `gh workflow run verify-nightly.yml --ref <branch> -f group=random` (or `gate`, `browser`, `visual`, `coverage`, `performance`). These runs report `verify-nightly:diagnostic`, verify only the requested scope, and never open or close the full Nightly issue. The scheduled run and the default `group=all` still run every group. While fixing a failure, use its narrow group and batch related changes before pushing; run the complete verification once the fix is ready. Superseded diagnostics cancel only another diagnostic of the same group and ref; complete runs retain their queue.

`verify-nightly:end` gives one verdict over every group and fails when any group did not succeed. On `main` it keeps one issue, "Verify Nightly is failing on main", open while the night is red, with each group's result, its artifact and its command; the next green night closes it. `bun verify-nightly <group>` runs a group on this machine at the same depth. Whatever a night finds is pinned as a regression in the suite that found it, which puts it in the `release` profile; a nightly-only test does not exist. Not in any workflow, each for a stated reason: `@apps/product-ts#explore:quint-system` (its pinned Rust evaluator is not in `mise.toml`, and it refuses to download tools), `@apps/product-ts#test:max` (the same suites as `test:stack` on fixed ports, at lower fidelity), and the Synthetic Population capacity benchmark (a local measurement). Browsers are Chrome on the Linux runners; no workflow runs another browser or platform.

If Verify PR terminates before Turbo returns a task verdict, the shard retains that task's exact planned hash as a failure. Missing verdicts never supply a passing result or a measured duration.

The required `verify:end` status is green only when every sharded Turbo task passes. `bun branches:cleanup` previews the removal of unused branches; `--apply` performs it, and daily Health runs it with `--apply`.

Standing live checks are Gherkin features tagged exactly `@synthetic` on the feature line, after `@domain:`, in the context that owns the promise. The environment is where the runner points. A `.feature` has no schedule. The harness does not run `@synthetic`. `specs/journeys/` stays untagged: those journeys run on the harness in `bun verify` and live on Health. Tagging them `@synthetic` would take them out of the harness.

Tagged: `specs/runtime/reaching-the-app.feature`, `serving-people.feature`, `declared-environment.feature`, `connected-services.feature`, `stored-files.feature`, `request-records.feature`; `specs/auth/sign-in.feature`; `specs/billing/payments.feature` (production checks that the keys are real and charges nobody); `specs/spaces/spaces.feature`, `live-updates.feature`; `specs/profile/finding-a-person.feature`. The `# live` objectives (`specs/<context>/*.openslo.yaml`) do not gate a deploy. Some count these checks (each daily Health run records one sample per feature, and every check must pass), some Grafana Synthetic Monitoring's checks every minute, some what people's own devices measure, the rest the requests and background work the server sees, all judged over 7 days with alerts generated from them ([Service level objectives](libs/observability-server-ts/README.md#service-level-objectives), [`docs/SLO_COVERAGE.md`](docs/SLO_COVERAGE.md)).

| Command | What it checks | Where |
| --- | --- | --- |
| `bun run synthetic` | `@synthetic` only | dev |
| `bun run synthetic:prd` | `@synthetic` only | production |
| `bun health` | journeys and `@synthetic` | production (daily Health) |
| `bun health:prd` | journeys and `@synthetic` | production |
| `bun run --filter @apps/product-ts health:objectives` | `# live` objectives | the `SECRETS_ENV` already loaded |

`@synthetic` added no workflow. `--synthetic` and `--objectives` together are refused. `--target staging` is refused. There is no staging: `test` means `dev`, `production` means `prd`. `--target` sets `SECRETS_ENV` for the host lookup inside the product script; pick the environment with `synthetic` or `synthetic:prd` so those secrets load. A failure names the scenario, the step, and the environment. `synthetic.check` is not its own span; the evidence record already names the feature and scenario.

Leave a check untagged until it can run on a dedicated synthetic identity, clean up, and leave no real side effect. That includes journeys that host, end, or join a space, solve a puzzle, or change an avatar (they already run live as journeys on the synthetic monitor account), anything that reads a real person's data, sends a real notification, or takes a real payment, and edge cases, destructive admin, and checks that are not idempotent. A synthetic check uses dedicated identities, never a real person's data. Host limits are `HOST_LIMITS` in `apps/product-ts/scripts/health.ts`. Specs carry no host tags. Infrastructure health, runtime invariants, and OpenSLO stay their own checks. The availability objective is `# live` so `bun verify` does not measure CI history from the harness.

`specs/journeys/` runs in `bun verify` against the full composition and, on Health, in a real browser against the deployment, one fresh device per scenario. Signed-in journeys trade `SYNTHETIC_MONITOR_TOKEN` at `POST /api/auth/synthetic-monitor/code` for fresh dedicated accounts; ratings and unfinished games never carry into another scenario. A live failure saves a screenshot under `apps/product-ts/.cache/critical-journeys/<scenario>/`. Liveness is `GET /api/health`. Readiness is `GET /api/health/ready` (`503` when `SELECT 1` fails within 3 s). UI tests in Check use happy-dom. `HARNESS_MODE=real` and `stack` use the same `Driver` on `Bun.WebView`.

While iterating, prefer `bunx turbo run tc test --filter=<pkg>` before a full verification; an unchanged package is a cache hit.

A journey that opens another signed-in device keeps a server-issued monitoring
continuation in its runner. It lasts ten minutes, is bound to the callback and
the deployment's secrets, and grants another normal single-use sign-in code for
that same monitoring account. It never reaches the browser. Omitting it starts
a fresh account, so separate journeys still share no personal state.

Live Health scenarios run serially: the primary Chrome storage is shared, so each scenario must finish its cleanup before the next opens a device. Other participants use isolated browser processes.

Use `gh workflow run health.yml --ref <branch>` (from a clone of the repository) for infrastructure health evidence from a branch. This does not grant a branch deployment access.

Health objectives run on `main` (scheduled or manual), so the rolling historical deficit is reported there rather than on a fix's PR. Branch Health runs still probe every environment. Objectives read GitHub Actions history with the workflow's `GH_TOKEN` and `actions: read` permission, including every run attempt and job page. No organization API credential is needed. Missing history credentials fail the objective with a setup error; they never count as passing checks. The request objectives read the metrics backend with `OBS_PROMETHEUS_URL`, `OBS_PROMETHEUS_USER` and `OBS_TEMPO_TOKEN`; missing credentials, no data or an unreachable backend fail them by name. A firing burn-rate alert fails the same job, which is how an alert reaches people while no Grafana instance is active.

CI jobs hand files to each other, and keep their reports, as GitHub Actions artifacts. The repository is public, so their storage is free; an R2 bucket held them while it was private and its artifact quota filled, and it is retired ([`ci-artifacts.tf`](libs/infra-shared-ts/tofu/stacks/fleet/ci-artifacts.tf)). Workflows upload with `actions/upload-artifact`; transfers (`verify-plan`, `verify-results-*`, `verify-evidence-*`, `release-verdict`) expire after a day and `verify:end` deletes a passing run's transfers as soon as it has read them; reports expire after three days. [`ci-artifacts.ts`](libs/tools-harness-ts/scripts/ci-artifacts.ts) reads and deletes them through the API. To read a run's artifacts, `gh run download <run id> -p '<name prefix>*' -D <directory>`.

Debug with `bun obs` before adding logs. Exit `0` found, `1` no match, `2` usage, `3` store unreachable. `--json` is for programs.

| Need | Command |
| --- | --- |
| It just happened | `bun obs last --window 10m` |
| Any id | `bun obs find <id>` |
| Everything one person did around a time | `bun obs person --name "…" --at "7pm MST" --place "Gilbert, Arizona" --source prod` |
| Failures only | `bun obs errors --since 24h` |
| Slow | `bun obs slow --since 1h --layer db` |
| A write | `bun obs mutation <mutation-id>` |
| A CI spec | `bun obs test '<exact test name>' --source <artifact>` |

`person` takes a name and an approximate time with a zone, and rebuilds everything that happened to every account of that name. It reads the traces carrying the account's `user.id`, then follows every `session.id` and `app.device.id` seen on them, so a crash before sign-in, a `client.error` and socket frames join; a trace naming another account is left out and counted. The report is the accounts and why each matched, the window in UTC, counts (traces, requests, errors, mutations, rejected), builds, devices, sessions, then PROBLEMS (every error, worst first, each with its `bun obs trace` and `bun obs span` command), then a TIMELINE in the person's zone and UTC: navigation, interactions, requests, mutations (`app.mutation.name` when recorded), rejections, room messages, errors, and spans over `--slow-ms` (default 1000). Database spans stay out of the timeline and are summed per trace; identical neighbours collapse; `--all` lifts the row and problem caps. An active account with no error says so and still shows the timeline. With nothing in the window it reports the last and next time the account was seen within 7 days, with the command to re-run there, and tells an unknown name from an account with no telemetry. `--json` is the same structure, `obs.person/v1` (`PersonData` in `@pkgs/observability-root-shared-ts/person-types`). Exit codes are unchanged.

Searches read their whole range: a full Tempo page is split by time until complete, `last` and `errors` list every error trace and then the newest activity, and a search that stops at its limit prints `WARNING truncated` (`truncations` in `--json`); `--all` raises the limit. Arizona is UTC−7 all year. Place matches the connection's city, region, or country, separate from the device clock, over all of an account's activity. `--source prod` loads `OBS_TEMPO_*` and `OBS_READONLY_DATABASE_URL`. It does not load `DATABASE_URL` or `GRAFANA_CLOUD_API_TOKEN`. Never hand an agent that admin token. Display names resolve in Postgres. Only the account id goes to Tempo. Email is never a span attribute.

Traces: harness writes `.cache/harness-report/<part>/traces/spans.ndjson` and Verify Nightly uploads `observability-traces-<run-id>`. `bun run dev` collects OTLP in a durable local journal (`--observability lgtm` also forwards to Grafana in Docker; `--no-observability` turns collection off). The journal and its discovery index survive stack shutdown and fresh starts. The supervisor writes unexpected process exits and their redacted stderr independently of the collector. `bun obs platform --service <worker-name>` reads retained Cloudflare runtime failures when platform termination prevents application export. Browser trace and log batches persist in local object storage before upload, retry after failures and reopening, and expire after 30 days. Releaseed Workers export traces, logs and metrics to the existing Grafana Cloud stack (Tempo, Loki and Mimir). Foundation manages environment-specific dashboard folders and alerts. `OBSERVABILITY_ENABLED=0` is the kill switch. Release fails closed without the collector URL and write token. Seed `GRAFANA_CLOUD_API_TOKEN` once with `bun run secrets:seed`.

Recording uses the OpenTelemetry API at boundaries (runtime entry, interaction, route, error, HTTP, SQL, room, sync, logger, test-failure sink). Domain code may import typed event, metric and reproducible-error contracts; recording stays in the shared root boundaries, and other manual observability imports stay confined to boundaries (`observability-boundary-imports.grit`). Span names are stable lowercase `{domain}.{action}` with no interpolated id. Attributes come from `ATTR`. Redaction is default-deny. Sampling is 100% locally and in CI. The default head sampler records all spans, including requests with an unsampled incoming context; an explicit sampler can override it. Who a span is for is bound once per unit of work with `bindIdentity` (`@pkgs/observability-root-shared-ts/identity-scope`, opened per request by the request telemetry middleware): spans open at that moment and every span started afterwards carry `user.id` and `app.device.id`, so stamping one span by hand is a lint error (`observability-identity-via-scope.grit`). The telemetry ingress states `service.name` and `deployment.environment.name` for every browser trace batch; a page reports `unstated`, because it cannot know which deployment served it, and a record under a name no deployment owns is missed by every per-environment query, dashboard and objective. Each outbox delivery runs in a savepoint and has an `outbox.deliver` span naming its consumer, event and attempt; a lost race (`40001`, `40P01`) is retried without spending an attempt. `request-records.feature` checks the trail itself on every Health run: the scheduled drain wrote to it in the last five minutes, every record names a deployed environment (or `health-probe`, the planted spans of `finding-a-person.feature`), and requests that need an account carry `user.id`. Telemetry is not the source of truth. A mutation stores its id and `traceparent` in the outbox. Independent signals, reliable event contracts and their limits: [observability framework](pkgs/observability-root-shared-ts/README.md). Product coverage and deployment gaps: [observability audit](libs/observability-server-ts/README.md).

## How a change lands

Commit and push only through `bun run git-sync` (message is a Conventional Commit, subject ≤ 72 characters, no trailing period). The script commits, pushes the feature branch, merges `origin/main`, pushes again, and fast-forwards local main. It does not force-push and does not push `main`. On conflict it aborts unless `--leave-conflicts`.

A commit that touches `specs/` or any `.feature` file is `spec:` or `spec(scope):` and may only change `specs/`, `.feature` files, and `docs/*.md`. Implementation follows in a later commit. `STEPS_CATALOG.md` files are generated and gitignored; refresh them with `bun run spec:catalog` after a step change. The ownership gate also recognizes those generated documentation files in historical commits.

`main` moves only when a person merges a green PR. Agents do not merge and do not use `--admin`. They may create branches and worktrees, push them and open pull requests ([`AGENTS.md`](AGENTS.md)). PR body follows `.github/PULL_REQUEST_TEMPLATE.md`.

Repo file names: markdown docs are `SCREAMING_SNAKE_CASE.md` (`README.md` matches); every other file and directory is `lower-kebab-case`. `bun run lint:naming` verifies; `bun run naming:fix` rewrites.

## Invariants that make a patch wrong

- Specs describe what a person observes. This file is a briefing. It is not a second product definition.
- One write path: `mutate()` / `defineMutation`. Domain SQL runs inside the mutation. Backend reads and changes go through the engine, never feature REST or RPC; the contract and the registered infrastructure categories that may keep a network client are [`docs/DATA_ACCESS.md`](docs/DATA_ACCESS.md).
- No `DELETE FROM` on a domain table. Framework `sync_engine_*` tables may hard-delete.
- No bare I/O. No `Io` bag, no silent wall-clock fallback.
- No access checks by reading `is_anon`, subscription rows, role names, or plan names from sub code.
- No new dependency patches (`bun patch`, `patches/`, `resolutions`).
- No `@deprecated` aliases or shim re-exports. Delete the old API and update call sites in the same change.
- No new `'off'` or `biome-ignore` for the Tiger-Style size caps in `biome.json` (lines per file, lines per function, params, nested callbacks, cognitive complexity, classes per file). Extract a function or a component.
- `pkgs/` stays product-agnostic.
- Infrastructure is OpenTofu, zero-ops, and web scale (Google, YouTube, Facebook, GitHub). Changes are `.tf` and `envs/*.tfvars.json` only.
- Vendors are simulated by Mockingbird. A gap in a simulated vendor is an issue on `crvouga/mockingbird`, not an in-repo mock.
- Assert invariants and crash. Handle or propagate every error. No empty `catch`.

## Spec index

Feature titles, one line each, so a session can route without listing the tree. Bodies stay in the `.feature` files.

**Identity** (`specs/profile/`): sign in and out; sign-in while offline; abandon signing in; finish signing in; Sign in with Apple; manage sign-in methods; sign out everywhere; the devices on an account; profile defaults; edit a profile; username rules.

**Auth** (`specs/auth/`): what people do at Google and Apple; confirming a matching account; keeping sign-in methods straight; how long a sign-in lasts; stolen sign-ins; when Google or Apple is having trouble.

**App** (`specs/runtime/`): the tabs and Settings; settings that stick; an open web tab works offline; reopening after connection restore; addresses that lead nowhere; an app too old; using the app without seeing it or without a mouse.

**Spaces** (`specs/spaces/`): create; a guest can host; how many spaces a person can host; rename; find and return; join from the lobby; join from a link; what a link leads to; presence; losing the connection; spaces need a connection; end; the host leaving ends the space.

**Chess** (`specs/chess/`): the host chooses the game; puzzle play is a feed; puzzles without an account; guest progress carries over; customize the feed; feed choices stick; customizing requires an account; choosing the next puzzle; an exhausted feed; only puzzles that can be solved; the solve flow; who may move; chess rules; retry, hint, solution; showing the solution; clock and skipping; attempt survives leaving and closing; arriving mid-puzzle; friends watch; puzzles offline; days of puzzles offline; finished offline counts once; daily allowance (20); the limit holds everywhere and only for guests; the limit is an invitation; rating; stats and game log; rating, solved, accuracy; reviewing a line.

**Games** (`specs/games/`), run for every game offering each: the game's choices shown to the whole space; game sessions with people and bots; rematches; returning after time away; the offline host's bot game; turns and a finished game; finding an opponent for the same game; history, review and per-game statistics.

**Connect Four** (`specs/connect-four/`): gravity and full columns; winning alignments; the full-board draw; Hard bots; accessible columns.

**Friends** (`specs/friends/`): friends require an account; friends need a connection; request accepted; declined or cancelled; requests reach the inbox; remove; block and unblock; another person's profile; profile changes reach other people; people search; friends in an open space.

**Billing** (`specs/billing/`): what the plans offer; what the plans tell a person; paid access belongs to one person; subscribe; trial and renewal; switch Plus plans; Plus credit from switching; switch payment provider; portal; cancel and subscribe again; failed payments; expired card; when paid access runs out; paid access while offline; refunds.

**Sync** (`specs/sync-engine/`): write, delete, checked notes, refused edits; count once; across devices; offline; a long time offline; after a crash; across app updates; arrive quickly; leave a shared space and rejoin; online-only actions.

**Room** (`specs/room/`): shared tally; who is in the room; owning the room; timed match.

**Matchmaking** (`specs/matchmaking/`): waiting for a match; being matched.

**Live checks** (`@synthetic`, in the owning context): reaching the app; serving people; the environment as planned; outside services; uploads; the request trail; signing in; payments; spaces; live updates; finding a person's trouble. Availability: `specs/runtime/availability.openslo.yaml`.

**Journeys** (`specs/journeys/`): critical journeys; joining from a link, and opening with no connection.

## Git hygiene

All changes to `main` go through a pull request. The OpenTofu repository ruleset
requires the repository-owned `verify:end` check and resolved review conversations.
GitHub CodeQL default setup is disabled. The declared ruleset requires a PR to
include current `main` before it merges, so concurrent integrations invalidate
stale verdicts. The missing post-merge and artifact verification is tracked in
the [delivery audit](docs/CD_PRACTICES.md).
A push dismisses stale approvals. Dynamic shards are enforced
by the aggregate verdict, including missing or failed shard evidence. Agents enable
auto-merge on eligible PRs under the [merge hold policy](#merge-holds). It waits for the same required
checks and resolved conversations. Squash is the only merge method and `main` requires
linear history, so each PR is one commit titled by the PR title. GitHub deletes merged
head branches automatically. The main ruleset has no bypass actors, including administrators.
No actor may merge a red PR or push directly to `main`. Release tags (`release-*`) cannot be moved or deleted. Actions are limited to
GitHub-authored actions, verified creators and the allowlist in
`libs/infra-shared-ts/tofu/modules/repository/actions.tf`, pinned to a commit SHA. Labels
are declared one file each in `libs/infra-shared-ts/tofu/modules/repository/labels/`.
Agents follow the [merge hold policy](#merge-holds). Settings GitHub
or the provider cannot express are recorded in
[`MIGRATION.md`](libs/infra-shared-ts/tofu/modules/repository/MIGRATION.md).
Repository settings and secret scanning remain owned by the bootstrap stack;
Infra applies the reviewed repository configuration when the stacks or the plan
policy change, before the shared services. Daily Health detects drift. Both jobs use the
same `repository-policy` concurrency group and the existing encrypted bootstrap
state. They run on `main` in the main-only `production` environment, using the
stored `GITHUB_ADMIN_TOKEN` and state credentials through OIDC. Each CI job
asserts the administration credential was injected before running OpenTofu; if
missing, it names `GITHUB_ADMIN_TOKEN` and the `shared` secret-store environment.
The built-in GitHub Actions token cannot administer repository protections. No new credential
is committed or copied from another checkout.

The fixed `--repository-policy` scope covers repository settings, branch rules,
Actions permissions, Dependabot and deployment environments. It excludes Actions
variables whose values depend on the CI identity. The saved-plan guard rejects
changes outside that allowlist, deletion, replacement and a first bootstrap.
The ordinary deletion policy and encrypted state backup still run. This requires
no Cloudflare credential or full bootstrap apply. CI never
creates the initial backend or changes unrelated global infrastructure.
The Rego gate refuses a missing `verify:end` requirement, weakened PR requirements, nonlinear history, any main bypass actor, stale-trunk verification, merge methods other than squash, disabled automatic
branch deletion, or disabled public-repository secret scanning/push protection.

Workspace setup installs repository-local Git defaults: prune remote references
on fetch, fast-forward-only pulls, simple pushes with automatic upstream setup,
and three-way conflict markers. Tag pruning is disabled so a fetch cannot delete
local tags. No git hooks are installed or allowed.

`bun run git:hygiene` fetches and reports every local branch; `--apply` deletes
eligible local branches, their leftover `branch.*` config, expired worktree
metadata, unreachable reflog entries and unreachable objects. A branch is
eligible when its tip is contained in `origin/main`, every commit unique to
it is already a patch on `origin/main` (the usual squash merge), or its tip is
reachable from an immutable `recovery/*` tag and that tip is at least 1 day old, and its remote
head matches or is absent. `main`, a checked-out branch, a branch
with an open pull request, and a branch committed within 1 day whose commits
are not on `origin/main` stay. A branch that still has commits neither
`origin/main` nor a recovery tag contains stays too, including one whose pull
request closed without merging. Deletion uses `git branch -d` and falls back to
`-D` only after that reachability check. Every deletion or retention prints a reason. Credentials or inventory
failures stop cleanup before any branch deletion. Cleanup reuses an
authenticated `gh` or Windows `gh.exe` login; no token is copied into the checkout.

T3’s **Settings → Worktrees → Cleanup**, scoped to this project, must enable
merge cleanup, settled cleanup with zero-day retention, and cleanup after the
last referencing thread is deleted. Keep uncommitted changes and untracked files;
active sessions, terminals, and shared worktrees must block removal. Do not use
age alone or “no commits beyond default” as permission to abandon work. Native
cleanup retains branch refs; run the local hygiene action after worktree removal.
The repository cannot set these server-owned preferences through `t3.json`.
A daily T3 audit reports drift and orphan branches and runs eligible local cleanup.
Its schedule is machine-owned; it does not replace the hosted gate or native cleanup.
Link every created or updated PR to its T3 thread so merging settles that thread.
The existing settlement action stops checkout-owned services before removal.

Hourly Health maintenance keeps the remote branch list to `main` and
branches with an open PR. It deletes integrated or merged heads. An unmerged
branch with no open PR (closed, diverged after merge, or never opened) and no
commit for 1 day is preserved first under an immutable `recovery/<sha>` tag.
Recovery tags cannot be changed or deleted, and no archive branch is created.
SHA-pinned links and abandoned work stay reachable; `git push origin <sha>:refs/heads/<name>`
restores a branch. Deletion uses an expected-SHA lease, so a branch changed
concurrently is retained by Git. Evidence such as screenshots goes in PR comments
(`gh pr comment --attach`), never on a branch of its own. Never remove a dirty or locked worktree, a live compatibility link, a stash,
or unpushed work to make a cleanup report green.

### Merge holds

Enable squash auto-merge on routine PRs, including CI scheduling and tooling
changes. GitHub waits for required checks and resolved conversations. The owning
agent fixes red checks, resolves merge conflicts and completes the PR template.

- Apply `do-not-merge` only when the maintainer explicitly asks to hold that PR.
  Disable auto-merge immediately. Preserve the hold until the maintainer releases it.
- Apply `needs-human` when proceeding requires a specific outstanding human
  decision or access only a person can grant. Examples include expanding a
  credential's authority, weakening a required protection or authorizing a
  destructive production operation. Record the decision needed and disable
  auto-merge. A file path or a failing check alone never triggers this label.
- When the decision is recorded or access is granted, clear the resolved
  agent-applied hold and resume auto-merge if no other hold remains. Preserve
  holds whose reason or owner is unknown.
