# @libs/harness-ts

The simulation fabric and product System, generic over what it boots. It is a
shell, like `@libs/client-app` and `@libs/server-app`: it knows virtual time,
the network, the load balancer, the simulated IdP and the SQL engines, and no
product sub. A **composition** says which subs a harness runs; the harness folds
it with the same `composeSubs` / `createClient` / `createServer` production
uses. Folding a sub includes that sub and the subs it contains. The shipped
product stays a flat list.

## Where a spec goes

A sub's spec lives with that sub: the specs of the package's
`specDomains` (`specs/<domain>/*.feature`, `*.qnt`) and
`libs/<sub>/tests/harness/`, run by the package's `test:spec`, against a
composition of only the slices it needs. A change to a sub the suite does
not compose leaves it cached.

| Suite | Composes | Why it is where it is |
| --- | --- | --- |
| `libs/chess-root-harness-ts/tests` | profile, spaces (chess only), chess, friends, notifications, search, billing | chess puzzles, a host picking the game, friends watching a puzzle live |
| `libs/friends-harness-ts/tests` | profile, spaces (no games), friends, notifications, search, billing | friend flows, spaces flows and people search (both read friends' tables) |
| `libs/profile-harness-ts/tests` | profile, billing | profile editing, and auth (platform, so it runs in the lowest sub) |
| `libs/billing-harness-ts/tests` | billing | the membership lifecycle through the payment provider node |
| `libs/runtime-harness-ts/tests` | everything (`APP_COMPOSITION`) | shell boot, the platform model, critical journeys — small on purpose |

There are no product random walks. A sub's state machine is a Quint model
(`specs/<domain>/<model>.qnt`) and its binding (`tests/quint/<model>.binding.ts`,
registered with `useQuintHarness(openHarness)` from `@libs/harness-ts/quint/world` in
`tests/quint/index.ts`): Quint draws the walks, each drawn step runs through
the binding's harness actions, and the product's state, read back by the
binding's `observe`, must equal the model's after every step — with every
standing property checked, since each action is an `s.apply`. See
[`specs/README.md`](../../specs/README.md).

The package graph decides a suite's home: turbo rejects dependency cycles, so a
suite lives in a package that may depend on every sub it composes. Two
subs read another's tables directly today — permissions reads
`billing_subscriptions`; spaces and people search read friends' — so billing
is in every composition and spaces' and search's flows run in friends. Each is a port waiting to
be declared ([`README.md`](../../README.md#repository)).

```ts
// libs/<sub>/tests/harness/open-<sub>-harness.ts
const SYSTEM = defineProductSystem(
  composeHarnessSlices('friends', [PROFILE_HARNESS_SLICE, FRIENDS_HARNESS_SLICE, BILLING_HARNESS_SLICE])
);
export const openHarness = (options?: OpenHarnessOptions) =>
  openSystemHarness(SYSTEM, options);
```

Each sub exports its slice (manifest, client, server, actions, reads,
properties, seeds, room host, browser pages) from `@libs/<sub>/harness/*`.
`composeHarnessSlices` adds the platform (auth, client-config, permissions, and
the population tables identity reads) and folds in production's order. Run one package's suite with
`bun run --filter @libs/chess-root-harness-ts test:spec`, one spec with
`bun run spec specs/games/puzzle-play.feature`.

## Hosts

| Host name | Factory | UI | SQL / HTTP |
| --- | --- | --- | --- |
| `in-process` (default) | `inProcessRuntime({ composition })` | Solid DOM (`@pkgs/ui-testing-solid-dom` in happy-dom under bun:test; embedded `App` in product-harness) | Seeded mockingbird-postgres + mockingbird-sqlite; in-process Hono `fetch`; caps include `partition` |
| `bun-webview` | `bunWebviewRuntime({ composition })` — registered on every product system | `Bun.WebView` per actor | Seed SQL + model network by default; `HARNESS_MODE=real` uses Mockingbird Postgres + Mockingbird S3 (booted by the app that registers `registerRealStackBooter` — `@apps/product-ts`'s `test:max` preload) and no `partition` cap; `HARNESS_MODE=stack` attaches to a separately booted [localhost stack](../../README.md#laptop) |

Open a run with `openHarness(system, options)` from
`@libs/harness-ts/open-harness/open-harness` — `system.run({ seed, runtime })` plus
snapshot restore. The product harness runs
`@libs/runtime/harness/app-composition`'s `APP_SYSTEM` the same way. An actor
opens an app link with `HarnessActor.openLink(path)` and reports its route with
`currentPath()` — how a guest with only a space's link gets in.

**Sign-in** — there is no dev provider. Every mode signs in through Google
or Apple against `@crvouga/mockingbird-service-oauth`: two simulated
providers, each with its own origin, account directory, browser sessions and
consent grants (`fabric/idp.ts`). In-process runs mount them as the `idp` and
`idp-apple` nodes on `createHarnessNet` (so either can be partitioned); the
localhost stack serves each on its own port. Every actor holds one Google
account (`<actor>@gmail.com`) and two Apple Accounts — one on the same Gmail
address (linking by email) and one on iCloud (only an explicit link joins
it). The actor's browser renders the provider's own pages as served
(`actors/document-page.tsx`) and walks them (`system/provider-walk.ts`:
chooser, sign-up, consent with Apple's Share / Hide My Email, and Apple's
`form_post` hand-off, whose Continue it presses as a browser without
JavaScript does), so a provider flow change fails the suite instead of
silently diverging.

Auth actions: `signInWithGoogle` / `signInWithApple` / `signInWithProviderAs`,
`confirmAccountLink` / `keepSeparateAccount` for the link-required question,
`abandonSignIn`, `connectSignInMethod` / `removeSignInMethod` /
`signOutEverywhere` on the account screen, and the provider-side stimuli
`appleRevokesApp` / `appleDeletesAccount`.

**Authoring** — scenarios are Gherkin steps and Quint bindings over the
package's `openHarness()`; code tests import `describe` / `test` from
`bun:test` and call it directly. Drive UI with named `defineAction`s from the
harness and the subs' `harness/*` (`s.apply(signInWithGoogle, 'alice')`).
Standing properties (`noErrorBoundary`, …) run after every checkpoint. Do not
use UI-inventory tap/fill helpers in product tests.

Faults (partition / restoreNetwork) are `defineAction`s gated by the `caps` read.
On the bun-webview real-mode host (no `partition` cap), `s.apply(partition, …)`
throws `ActionNotEnabled`.

`harness.net.holdHttp(actor, path)` holds a request before admission; aborting
it prevents the write. `{ admitted: true }` instead owns the complete request
body at server ingress, so a later client abort or client-path loss cannot
revoke the admitted work. `acceptWithoutAnswer()` releases processing while
withholding its answer; `releaseHttp` restores delivery. Closing the harness
cancels held work before draining and closing the server database.

**SQL fabric** — in-process harness always uses **mockingbird-postgres** + **mockingbird-sqlite**
(checkpoint format `mixed-pgmm-sqlm`). Each composition migrates once into a
seed, `<package>/.cache/harness-seed-<composition>.pgmm.json`, fingerprinted by its
schema and migrate; every `openHarness` clones it. The default migrate
(`migrateCompositionPostgres`) applies the framework tables, the composition's
domain schema and the IdP; the full composition passes the production runner.
Fidelity-max / `HARNESS_MODE=real` uses **postgres-mockingbird-server** (+ Mockingbird S3)
outside this fabric.

Engine selection lives in the harness (`getHarnessSqlEngines` / fabric) — not in
product libs. ProductHarness web may still load SQLite WASM from
`apps/product-ts/public/generated/`.

**Billing** — a composition that sells something (`billingOffer` on its
slice) gets a **payment provider node** (`fabric/billing.ts`): Stripe,
simulated (`@crvouga/mockingbird-service-stripe`), at `HARNESS_BILLING_URL`
with its own state, the way it gets the simulated Google. Its catalog,
billing portal configuration and webhook endpoint are what the app's own
offer reconcile creates. Every API instance holds the production Stripe
adapter to it (`createStripeMembershipBilling`, registered in its
`MembershipProviders`) through the network; the provider delivers **signed
webhooks** (`Stripe-Signature`, on the harness clock:
`fabric/billing-webhooks.ts`) back through the load balancer to
`/api/billing/callback/stripe`, and billing's only write path is that
callback route — exactly how Stripe reaches production. The team can
**switch payment provider** (`HarnessBillingProviders.switchCheckout`,
billing's `switchPaymentProvider` action): a second Stripe account boots as
a node with its own id, origin (`harnessBillingOrigin`), keys and state, new
checkouts go there, and every earlier provider keeps serving its members —
each API instance re-reads the registry per request, as a redeploy with the
new configuration would. The actor's browser loads Stripe's hosted checkout
and billing portal from the provider's origin and renders them as served
(`actors/document-page.tsx`), so `subscribeToPlus` / `cancelPlus` /
`resumePlus` / `switchPlusInterval` type into and tap Stripe's own pages.
`observeMembership(kind)` is the tester acting at the provider with the
Stripe SDK in test mode: the provider's clock run ahead (renewals, as a test
clock runs), Stripe's **test cards** (`pm_card_chargeCustomerFail`),
subscription updates, refunds, event **redelivery** — never a clock jump for
the rest of the harness.
`checkoutPlusAtProvider` pays a fresh checkout session at the provider (the
billing screen keeps Subscribe hidden while the grace window still grants
access). `advanceBillingClock(ms)` is the virtual-time escape hatch; the
grace-window rule itself is unit-proven in `@libs/permissions`.

**Notifications are hints** — every optional notification the harness
relays passes one seeded gate, `harness.notifications`
(`@pkgs/harness-root-shared-ts/notification-policy`): the provider's
webhooks (channel `billing-webhook`) and every server pubsub publish, which
carries `notifyUser` wake-ups (`server-push`). The default delivers
everything unchanged; `setNotificationPolicy` (or `setPolicy` on the gate)
suppresses, drops, duplicates, delays, reorders or misdirects them, for all
channels or one, on virtual time and reproducibly from the policy's seed.
A suite runs the same schedule with notifications on and off and asserts the
same outcome. Provider faults are the simulated vendor's own:
`HarnessBillingProvider.injectFault` adds a Mockingbird fault rule (provider
unavailable, rate-limited, or a write that succeeds with its response lost)
that only the API servers' requests meet, for a window on the provider's
clock; `clearFaults` ends it.

**System snapshots** — `openHarness({ snapshot: '<id>' })` restores a
committed fixture from the running package's `fixtures/snapshots/<id>.json`
(portable logical dump: server/client SQL rows + client KV + rooms + clock). A stale `localSchemaVersion` fails restore.

**Host details**

- **`in-process`** — the network mesh (`partition`) is first-class. Server schema is migrated
  **once** per composition into its seed; each `openHarness` clones that seed
  instead of re-running DDL. UI runs on **virtual
  time**: `@pkgs/bun-test-solid-client-ts/preload` installs a happy-dom document and
  compiles workspace `.tsx` with `@solidjs/babel-plugin` + the Lingui macro
  (`@libs/harness-ts/preload` narrows it to a phone viewport) (CSS modules → class-name proxies, media assets → paths);
  `bun test` runs with `--conditions=browser --conditions=development` so Solid
  resolves to its browser dev build. Each actor is one `MultiAppSolidDomSession`
  mount (`launch-actor.ts` → `createSolidDomDriver`); every actor's app keeps
  running (room connections, presence, subscriptions), but only the focused
  actor's container is attached to the document — parked ones are detached,
  not disposed, and reattach on focus. Waits are pump-driven
  (`createHarnessWaitPump` → `runFor`), deadlines on the wall clock.
- **`bun-webview`** — wall time. Default: model network + seed SQL.
  `listenHarnessHttpServer` binds Hono on `127.0.0.1:8787` and enforces createHarnessNet
  crash/partition (actor id via `x-harness-actor`). Tests drive `Bun.WebView`;
  product-harness embeds the web origin URL. `HARNESS_MODE=real` boots sidecars via
  `ensureMaxFidelityStack` (Mockingbird Postgres + Mockingbird S3), serves the web client
  (`apps/product-ts/scripts/serve-max-web.ts`), and does not enable `partition`. Snapshot auth KV
  is injected per actor WebView before hydrate.

**Evidence** — each spec part writes into its own bucket,
`<pkg>/.cache/harness-report/<part>/`, the `test:spec` turbo `outputs`: JUnit
output, conformance evidence under `evidence/`, model evidence under `models/`,
and observability traces under `traces/` for `bun obs test`
([`README.md`](../../README.md#correctness-machinery)). The DOM preload uses
`@pkgs/bun-test-solid-client-ts/css-module` to isolate CSS module selectors with portable
names. Reused local names such as `cell` and `content` cannot cross components.
