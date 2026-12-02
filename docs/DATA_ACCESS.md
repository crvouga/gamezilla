# Data access

The sync engine is the one application API for reading and changing backend
data. This document states the contract, classifies every place the repository
still reaches the network and why, and explains the check that keeps every other
file off the network. The API itself is in the
[sync engine reference](../pkgs/sync-engine-shared-ts/README.md).

## Contract

- A backend read is a query: `defineQuery` with `implementQuery`, observed with
  `createQuery`.
- A change is a mutation: `defineMutation` with `implementMutation`. A
  replicated mutation applies locally and uploads; `execution: 'server'` runs
  only on the server. Progress and the typed result of a server-only mutation
  are observed with `useMutationOutcome`.
- A feature never constructs an HTTP request, builds a cache key, polls an
  endpoint, calls `fetch`, imports `useHttpClient` or a provider SDK, or adds a
  REST or RPC route. A need the engine cannot express is a gap in the engine.
- HTTP stays in the engine transport, the identity port, provider adapters
  behind server-only operations, and the few places in the categories below.
  Billing has no entry and may not get one.

## Categories

Every file that may use a network client has exactly one.

| Category | Meaning |
| --- | --- |
| `ENGINE_TRANSPORT` | Carries engine traffic, or builds the one `HttpClient` and live-update socket the engine and ports share. |
| `AUTH_BOOTSTRAP` | Obtains, refreshes or attaches identity before any query can run. |
| `PROVIDER_INGRESS` | Server-side only: calls a vendor API, or is the edge entry that routes requests. Never in a client bundle. |
| `BINARY_TRANSFER` | Moves large payload bytes. Metadata, authorization and operation state are still an engine mutation. |
| `ROOM_BOUNDARY` | Room admission and tick-rate gameplay sockets, which are not synced rows. |
| `INJECTED_CLIENT` | A package-level client that only calls the `HttpClient` it is constructed with, behind a typed port. The check refuses it a URL, a client import or a socket of its own. |
| `OBSERVABILITY` | Telemetry, bug reports and diagnostic reporting. Carries no feature data. |
| `CONNECTIVITY_PROBE` | Reachability checks, deadlines and request classification. Carries no feature data. |

## Inventory

### Checked files

These files are registered in
[`data-transport-owners.ts`](../libs/tools-harness-ts/scripts/data-transport-owners.ts).
The registry is the source of truth; a table row here repeats an entry and must
change with it. No category admits feature data: a feature is a query or a
mutation, with no exception and no list of files waiting to become one.

| File | Category | Why it may keep a network client |
| --- | --- | --- |
| `apps/product-client-ts/src/main.tsx` | ENGINE_TRANSPORT | wall that turns the one global fetch into the injected HttpClient |
| `apps/product-ts/src/main.tsx` | ENGINE_TRANSPORT | wall that turns the one global fetch into the injected HttpClient |
| `libs/app-env-client-ts/src/client-env-context.tsx` | ENGINE_TRANSPORT | installs the one HttpClient the engine and every port share |
| `libs/app-root-client-ts/src/wall-client-env.ts` | ENGINE_TRANSPORT | composes the origin-aware HttpClient, the health probe and the live-update socket the engine hydrates over |
| `libs/app-root-shared-ts/src/auth-provider.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `libs/app-root-shared-ts/src/create-authenticated-fetch.ts` | AUTH_BOOTSTRAP | attaches the session credentials to the shared fetch |
| `libs/auth-client-ts/src/auth-bridge.tsx` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `libs/auth-client-ts/src/use-identity-refresh.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `libs/auth-shared-ts/src/client-request-auth.ts` | AUTH_BOOTSTRAP | builds the credential headers every authenticated request carries |
| `libs/auth-shared-ts/src/ensure-anon-auth-fetch.ts` | AUTH_BOOTSTRAP | creates the anonymous identity before any query can run |
| `libs/auth-shared-ts/src/refresh-auth-fetch.ts` | AUTH_BOOTSTRAP | refreshes the session token before any query can run |
| `libs/auth-shared-ts/src/synthetic-device.ts` | AUTH_BOOTSTRAP | marks a monitor device synthetic at identity bootstrap |
| `pkgs/auth-inhouse-client-ts/src/auth-client-http.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `pkgs/auth-inhouse-client-ts/src/auth-client-linking.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `pkgs/auth-inhouse-client-ts/src/auth-client-oauth.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `pkgs/auth-inhouse-client-ts/src/create-inhouse-auth-client.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `pkgs/auth-inhouse-client-ts/src/email-link-auth-client.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `pkgs/auth-inhouse-client-ts/src/in-process-open-auth-session.ts` | AUTH_BOOTSTRAP | identity port adapter: sign-in, refresh and session tokens |
| `apps/product-ts/src/worker.ts` | PROVIDER_INGRESS | edge Worker entry that routes /api requests to the API handler |
| `libs/db-shared-ts/src/cli-io.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/infra-shared-ts/src/planetscale-backups.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/infra-shared-ts/src/worker-state.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/cf-account-id.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/cf-api-token.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/cli-io.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/cloudflare.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/feedback-secrets.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/google-oauth-client.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/tts-secrets.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/secrets-shared-ts/src/turbo-token.ts` | PROVIDER_INGRESS | operator tooling that calls a vendor API; never ships to a client |
| `libs/app-root-client-ts/src/app-services-provider.tsx` | BINARY_TRANSFER | hands the authenticated fetch to the speech client |
| `pkgs/tts-root-client-ts/src/solid.tsx` | BINARY_TRANSFER | streams audio bytes; authorization stays with the caller |
| `pkgs/tts-root-client-ts/src/tts-client.ts` | BINARY_TRANSFER | streams audio bytes; authorization stays with the caller |
| `libs/room-app-shared-ts/src/create-room-service.ts` | ROOM_BOUNDARY | forwards a room request to the room Durable Object |
| `libs/spaces-client-ts/src/room-transport-factory.tsx` | ROOM_BOUNDARY | room socket or admission; tick-rate gameplay, not synced rows |
| `libs/spaces-client-ts/src/space-room-admission.ts` | ROOM_BOUNDARY | room socket or admission; tick-rate gameplay, not synced rows |
| `libs/spaces-client-ts/src/wall-room-transport.ts` | ROOM_BOUNDARY | room socket or admission; tick-rate gameplay, not synced rows |
| `libs/spaces-shared-ts/src/space-room-url.ts` | ROOM_BOUNDARY | room socket or admission; tick-rate gameplay, not synced rows |
| `apps/product-client-ts/src/root.ts` | OBSERVABILITY | startup bug-report endpoint before the app exists |
| `apps/product-ts/src/browser-network-evidence.ts` | OBSERVABILITY | records which /api requests a verified browser made as evidence |
| `apps/product-ts/src/root.ts` | OBSERVABILITY | startup bug-report endpoint before the app exists |
| `libs/app-root-client-ts/src/boot-browser-observability.ts` | OBSERVABILITY | builds the telemetry endpoint URLs for the browser exporters |
| `libs/observability-shared-ts/src/route-groups.ts` | OBSERVABILITY | names the route groups telemetry is aggregated by |
| `libs/observatory-client-ts/src/live-report-client.ts` | OBSERVABILITY | streams the live-session report an operator watches |
| `libs/observatory-client-ts/src/live-session-reporter.tsx` | OBSERVABILITY | reports the live session and ends it when the page is discarded |
| `pkgs/feedback-client-ts/src/debug-recording.ts` | OBSERVABILITY | records the requests a bug report attaches |
| `pkgs/feedback-client-ts/src/sender.ts` | OBSERVABILITY | sends a bug report |
| `pkgs/feedback-client-ts/src/wall-browser.ts` | OBSERVABILITY | wall that turns the one global fetch into the injected HttpClient |
| `pkgs/feedback-client-ts/src/wall.ts` | OBSERVABILITY | wall that turns the one global fetch into the injected HttpClient |
| `pkgs/observability-root-client-ts/src/browser.ts` | OBSERVABILITY | delivers telemetry or diagnostics; carries no feature data |
| `pkgs/observability-root-client-ts/src/experience-requests.ts` | OBSERVABILITY | delivers telemetry or diagnostics; carries no feature data |
| `pkgs/observability-root-client-ts/src/http-span-exporter.ts` | OBSERVABILITY | delivers telemetry or diagnostics; carries no feature data |
| `apps/product-ts/src/cross-origin-fetch.ts` | CONNECTIVITY_PROBE | live-journey device transport that reaches the stack under verification across origins |
| `apps/product-ts/src/live-browser.ts` | CONNECTIVITY_PROBE | live-journey driver that waits on /api/health of the stack |
| `libs/app-root-client-ts/src/offline-client-env.ts` | CONNECTIVITY_PROBE | bounds every request by a deadline while the origin is down |
| `libs/app-root-shared-ts/src/is-api-request-path.ts` | CONNECTIVITY_PROBE | tells an API request from a static asset request |


`pkgs/sync-engine-client-ts` is the engine transport itself
(`DATA_TRANSPORT_PACKAGES`), so none of its files is registered.

Three files in `apps/product-ts/src` (`browser-network-evidence.ts`,
`cross-origin-fetch.ts`, `live-browser.ts`) are live-journey verification code
that sits in product source. They carry their nearest category and are
candidates to move into a harness package, which the check does not govern.

### Packages the check does not govern

Server routes, adapters, harnesses and scripts are not product client source.
They are classified here by role from a search for `fetch`, `useHttpClient`,
`/api/` URLs, RPC clients, `clientAuthHeaders`, `XMLHttpRequest` and
sockets; the check does not read them.

| Packages | Category | Role |
| --- | --- | --- |
| `pkgs/sync-engine-client-ts`, `pkgs/http-client-shared-ts`, `pkgs/http-client-client-ts`, `pkgs/pubsub-websocket-shared-ts`, `pkgs/pubsub-websocket-server-ts`, `pkgs/async-root-shared-ts` | ENGINE_TRANSPORT | The HTTP client port, its origin awareness and retries, the live-update socket and the engine's own wire. |
| `apps/product-api-ts`, `libs/app-root-server-ts`, `libs/*-server-ts` routes, `apps/synthetic-population-worker-ts` | PROVIDER_INGRESS | Where requests terminate and where the server calls other services. |
| `pkgs/billing-stripe-*`, `pkgs/billing-paddle-*`, `pkgs/auth-inhouse-server-ts`, `pkgs/auth-inhouse-shared-ts`, `pkgs/llm-openai-*`, `pkgs/llm-root-shared-ts`, `pkgs/tts-elevenlabs-shared-ts`, `pkgs/secret-provider-*`, `pkgs/object-store-s3-shared-ts`, `libs/chess-puzzle-server-ts` | PROVIDER_INGRESS | Vendor and dataset adapters behind a port. |
| `pkgs/observability-*`, `libs/observability-server-ts`, `pkgs/feedback-server-ts` | OBSERVABILITY | Exporters, probes, and bug-report delivery. |
| `pkgs/room-adapter-*` | ROOM_BOUNDARY | The room socket transport and the Durable Object adapter. |
| `pkgs/matchmaking-root-client-ts/src/client.ts` | INJECTED_CLIENT | package-level client that only calls the HttpClient it is constructed with; callers see a typed port, never a URL |
| `libs/*-harness-ts`, `pkgs/*-harness-ts`, `apps/harness-ts` | ENGINE_TRANSPORT | Harness wiring that routes the same calls to in-process servers; never shipped. |
| `scripts/` of apps and libs, `apps/product-api-ts/scripts` | CONNECTIVITY_PROBE | Health, readiness and release verification against a running stack. |

## How the check works

`libs/tools-harness-ts/scripts/data-boundaries.ts` runs in the `lint` of every
governed package: `libs/*-client-ts`, `libs/*-shared-ts`,
`apps/product-client-ts`, `apps/product-ts` and `pkgs/*-client-ts`. It parses
production source under `src/` (tests, stories and scripts are skipped) and
reports each of these:

| Rule | Construct |
| --- | --- |
| `data-fetch` | A call to `fetch`, `fetchFn`, `fetchImpl` or `x.fetch`, a read of `.fetch`, `typeof fetch`. |
| `data-http-client` | A value import of `useHttpClient` or `HttpClientProvider`, or of an http-client module that creates or wraps a client. Type-only imports and error helpers do not count. |
| `data-api-url` | A string or template that starts with or contains `/api` as a path segment. |
| `data-rpc-client` | `hono/client`, or a call to `hc`. |
| `data-auth-headers` | `clientAuthHeaders`. |
| `data-socket` | `new WebSocket`, `XMLHttpRequest`, `EventSource`, `sendBeacon`, or the web room and pub/sub socket transports. |
| `data-provider-sdk` | `stripe`, `@stripe/*`, `@paddle/*`, `@pkgs/billing-stripe-*`, `@pkgs/billing-paddle-*`, `@pkgs/billing-providers-*`, `googleapis`, `google-auth-library`, `@google-cloud/*`, Apple sign-in SDKs. |

The Biome rules `import-billing-vendor.grit` and `import-auth-vendor.grit` stay
as they are and cover every package, including the ones this check does not
govern.

A file with a use that is not in the registry fails with its path, line and
construct, and says to define a query or mutation instead. A registered file
that no longer uses a network client fails as stale, so an entry is deleted with
the code that needed it. A file registered as `INJECTED_CLIENT` fails when it
does anything but call the client it is handed. The test also fails when any
registry entry names a billing file that is not provider ingress.

## Binary payloads

A file, CSV or image is not sent by a feature. The feature calls
`engine.blobs.put`, receives a `BlobRef`, and passes it as a field of a mutation;
the engine uploads the bytes, resumably and idempotently, before the mutation is
submitted. A caller that stops, or gives up on an interrupted upload, withdraws
the request with `engine.cancelUnacceptedMutation`; once the server has accepted
it, it runs to its outcome. See the blob section of the
[sync engine reference](../pkgs/sync-engine-shared-ts/README.md).

## Adding a network client

There is no path for a feature. If the file is infrastructure, add it to the
registry under the category that names its job. If it is a package client, make
it call an injected `HttpClient` and register it as `INJECTED_CLIENT`. Anything
else is a query or a mutation.
