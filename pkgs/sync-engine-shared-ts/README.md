# Sync engine API reference

The one-stop reference for designing against the sync engine's public API.
It describes **what you can call and what it promises**, not how it works.
Mechanism, protocol rules, failure model and the locked design decisions are in
the [design document](../sync-engine-server-ts/README.md); hard repo rules are
in [`AGENTS.md`](../../AGENTS.md). Check an API change against the
[design checklist](#design-checklist) before proposing it.

## The one pattern

```text
components observe local data  ->  the engine persists and synchronizes it
                               ->  background updates refresh the UI reactively
```

Every read is a **query definition** observed through `createQuery`, whatever
its source: a database row, a SQL aggregate, a provider API, or a composition.
Every write is a **mutation**, replicated or server-only, whose progress and
typed result are observed through the engine. Nothing in a component touches the
network, a cache key, framework storage, a polling loop or an invalidation call. The device holds the data in
SQLite; the server is the authority.

## Package map

The five logical entrypoints (`client`, `server`, `shared`, `harness`,
`solid`) are spread over these packages. Import from the package that owns the
symbol.

| Package | Holds |
|---|---|
| `@pkgs/sync-engine-shared-ts` | `defineQuery`, `defineMutation` (replicated or `execution: 'server'`), registries, `defineTopicMap`, mutation types, operation outcome types, soft-delete helpers, wire types (`v2`), bounds |
| `@pkgs/sync-engine-results-shared-ts` | Result helpers: `rankEntries`, `topEntries`, `pageOf`, `appendPage`, `wireCount`/`wireScore`/`wireInstant`, `sessionQuery`, `prewarmSpecs`, runner types and registry, server-mutation executor types and registry, the blob contract (`BlobRef`, `blobField`, `BlobStore`, `BlobReader`, blob limits and wire types) |
| `@pkgs/sync-engine-server-ts` | `createSyncApp`, `implementQuery`, `implementMutation`, `createOperationWorker`, `createExternalReads`, `recordExternalEvent` / `processExternalEvents`, `notifyChannels`, `pruneMutationArtifacts`, `pruneOperations` |
| `@pkgs/sync-engine-client-ts` | `createLocalSyncEngine`, `createSyncHttpClient`, `createSyncEnginePool`, `SyncEngine.openOperation`, Solid hooks (`createQuery`, `useSyncEngine`, `useMutationClient`, `useMutationOutcome`, ...) |
| `@pkgs/sync-engine-snapshots-client-ts` | `QueryState` and its parts, per-scope observation (consumers import the types), the device-side blob staging and uploader behind `engine.blobs` |
| `@pkgs/sync-engine-harness-ts` | Deterministic harness, in-memory engine, the kitchen-sink example app, `result-world` fixture |

## Reading data: three query forms

All three are `defineQuery(...)`, share one registry, one `POST /query`
transport, one authorization model and one subscription lifecycle, and are
observed the same way. They differ in what the server sends and where the
device stores it.

| Form | You define | The device stores | Use it for |
|---|---|---|---|
| Entity | `name`, `params?`, `run` (returns rows per table) | Upserted rows in domain tables, rebased under pending writes | Records people edit offline |
| Readable entity | An entity query plus `read(params)` (local SQL) | Same, and `createQuery(def, params)` reads `Row[]` | An entity read through the unified API |
| Result | `name`, `params?`, `result` schema (no `run`) | One JSON value per exact scope, replaced atomically | Statistics, aggregates, leaderboards, series, pages |

### Entity query

```ts
export const orderLines = defineQuery({
  name: 'orderLines',
  params: z.object({ orderId: z.string().min(1) }),
  sampleParams: { orderId: 'order-sample' },
  entryChannel: ({ orderId }) => [`order:${orderId}`],
  read: ({ orderId }) =>
    sql<{ id: string; sku: string }>`SELECT id, sku FROM order_lines
      WHERE order_id = ${orderId} AND deleted_at IS NULL ORDER BY id`,
  async run({ db }, { orderId }) {
    return { order_lines: await db.query(sql`SELECT id, order_id, sku, deleted_at
      FROM order_lines WHERE order_id = ${orderId}`) };
  },
});
```

Rules: `run` returns rows per table **including tombstones** (select
`deleted_at`, never filter on it, no inline `LIMIT`); `limit` defaults to 2000
rows and is a hard cap; `read` and every UI read filter `deleted_at IS NULL`.
Deletion is data (`deleted_at`); absence from a result never deletes a row.

| Field | Meaning |
|---|---|
| `name` | Wire name. A breaking change ships as a new name |
| `params` | Standard-schema validator; validated on both sides |
| `sampleParams` | Needed when the schema rejects `{}` (tooling runs the query with it) |
| `authorize(ctx, params)` | Real authorization; default denies anonymous callers |
| `entryChannel(params, ctx)` / `false` | Wake topics from scope and params; `false` = reconcile only |
| `limit` | Hard row bound |
| `read(params)` | Local SQL; makes the definition observable via `createQuery` |

### Result query (contract, shared)

```ts
export const salesTotal = defineQuery({
  name: 'salesTotal',
  params: z.object({ storeId: z.string().min(1) }),
  result: z.object({ orders: count, revenueCents: count }),
  retention: 'essential',
  prewarm: ({ actorId }) => ({ storeId: actorId }),
  staleAfterMs: 60_000,
  entryChannel: ({ storeId }) => [`store:${storeId}`],
});
```

| Field | Meaning | Default |
|---|---|---|
| `result` | Standard-schema for the **final** value; validated by the server before sending and by the client before storing | required |
| `version` | Result schema version; part of scope identity. Mismatch -> `unsupported` | `1` |
| `retention` | `'essential'` (kept for offline use, evicted last) or `'opportunistic'` | opportunistic |
| `staleAfterMs` | Age after which the state reports `stale` and the engine revalidates | 5 min |
| `maxBytes` | Bound on the serialized value (hard ceiling 256 KiB) | 64 KiB |
| `sources` | Extra tables the SQL cannot show; added to the tables inferred from the SQL | none |
| `period(nowMs)` | `{ key, endsAtMs }` for day/week/season windows; scope identity includes the key | none |
| `prewarm(identity)` | Params to hold for the whole session, or `null` | none |
| `entryChannel` | Wake topics from scope and params (works for an empty result) | host default |

Result shapes are whatever the schema says: scalar, summary object, ordered
list, grouped/time-bucketed series, or a page. The value must be bounded and
JSON-serializable; counts, scores and timestamps are normalized by the runner.

### Result runner (server only)

```ts
export const salesTotalRunner = implementQuery(salesTotal, {
  authorize: async (ctx, { storeId }) => storeId === ctx.env.actorId,
  async run({ db }, { storeId }) {
    const [row] = await db.query(sql`SELECT COUNT(*) AS orders,
      COALESCE(SUM(total_cents), 0) AS cents FROM orders
      WHERE store_id = ${storeId} AND deleted_at IS NULL`);
    return { orders: wireCount(row?.['orders']), revenueCents: wireCount(row?.['cents']) };
  },
});
```

The runner may only **read**; it may filter live rows, aggregate and use
`LIMIT` for the final result. It runs in one transaction snapshot, so several
statements (top entries, "my rank", totals) are mutually consistent. Return
`computedAsOf(value, asOfMs)` when the inputs lag the query time. The runner's
source tables are inferred from its SQL (joins, CTEs, subqueries); declare
`sources` only when inference cannot see a dependency.

### Registering

```ts
const queries = queryRegistry([orderLines, salesTotal]);
const queryRunners = resultRunnerRegistry([salesTotalRunner]);
createSyncApp({ queries, queryRunners, mutations, topicMap, /* ... */ });
```

`createSyncApp` fails at startup if a result contract has no runner, a runner
has no contract, or a runner implements a different contract object.

### Helpers for result runners

| Helper | Purpose |
|---|---|
| `rankEntries(entries, policy?)` / `topEntries(entries, n)` | Deterministic order (score, then id); tied scores share the best rank (`1,1,3`) |
| `pageOf({ items, snapshot, cursor, size })` | A page of one ranking snapshot, or `{ kind: 'restart' }` when the cursor's snapshot changed |
| `appendPage(feed, page)` | Accumulate pages; returns `null` (restart) instead of mixing snapshots |
| `snapshotTokenOf(items)`, `encodeCursor`, `decodeCursor` | Page cursor pieces |
| `wireCount`, `wireScore`, `wireInstant` | Normalize bigint/numeric strings/dates from the database |
| `computedAsOf(value, asOfMs)` | Report how current the inputs were |

### Reading from any source

A result query contract says nothing about where its value comes from. The
runner picks the consistency model:

```ts
export const subscriptionSummary = defineQuery({
  name: 'subscriptionSummary',
  result: planSummary,
  retention: 'essential',
  sources: ['external:billing'],
});

implementQuery(subscriptionSummary, {
  async compose({ env, external }) {
    const read = await external.read(
      { key: `billing:${env.actorId}`, maxAgeMs: 30_000, maxStaleMs: 86_400_000 },
      () => billing.readSummary(env.accountId)
    );
    return read.value;
  },
});
```

| Runner | Consistency | Source currency |
|---|---|---|
| `implementQuery(def, { run })` | One `REPEATABLE READ READ ONLY` transaction snapshot | Live tables at validation time, or `computedAsOf` |
| `implementQuery(def, { compose })` | **No** snapshot: each statement is its own read and no transaction is held while waiting on a provider | The oldest `asOfMs` of the `external.read` calls it made (reported as `freshness.sourceAsOfMs`), or `computedAsOf` |

`external.read` is a shared, bounded, single-flight cache: concurrent and
repeated readers share one provider call, a slow provider is cut off at the
deadline (the load keeps warming the cache), a failure serves the stale value
with its true age or answers `retry_later`, the retry-after hint becomes a
backoff, and the number of distinct reads in flight is capped. A batch runs its
non-composed items first and composed items concurrently, so one slow source
never holds an unrelated result hostage. When a consistent snapshot is required,
read a server-owned materialization instead (a table kept current by provider
events and reconciliation): that is an ordinary `run` runner, and the choice
stays behind the implementation. Queries never perform a business side effect:
refreshing, prewarming or reopening one cannot create anything.

External sources have no SQL dependencies to infer, so a contract declares a
pseudo-source (`external:<name>`) in `sources`; a server write path that
changes it announces it with `notifyChannels({ topics, tables: ['external:<name>'] })`
and subscribed scopes wake like any other.

## Writing data: mutations

```ts
export const addLine = defineMutation({
  name: 'addLine',
  args: z.object({ id: z.string(), orderId: z.string(), sku: z.string() }),
  pendingUx: 'instant',
  async run({ tx, env }, { id, orderId, sku }) {
    await tx.run(sql`INSERT INTO order_lines (id, order_id, sku, owner_id)
      VALUES (${id}, ${orderId}, ${sku}, ${env.actorId})`);
  },
});
```

The same `run` executes locally (immediately, in the local transaction) and on
the server (replay, in one Postgres transaction as the authenticated actor).

| Field | Meaning |
|---|---|
| `name`, `args` | Wire name and validator (a breaking change ships as a new name) |
| `run({ tx, env }, args)` | SQL only. `tx.query/run`. Hard `DELETE` of domain rows is rejected; soft-delete (`softDeleteById`, `LIVE_ROW_SQL`) |
| `pendingUx` | `'instant'` (optimistic; a later server refusal surfaces through `useUnheardRefusals`), `'local'` (a refusal raised while applying on the device is recorded as a visible refusal; no peer fanout), `'pending'` (the caller awaits the server verdict; no peer fanout) |
| `requiresOnline` | Refuse with `OFFLINE` instead of queueing |
| `constraintErrors` | Map database constraint names to permanent rejections |
| `contentRulesTime` | Evaluate content rules at `'created'` or `'replayed'` time |

`env` carries `actorId`, `deviceId`, `accountId`, `isAnon`, `now()`,
`createId()` (and `serverNow()` on replay). All time and ids come from `env`;
SQL may not mint them. Throw `MutationError(code, message, meta?)` for a domain
refusal. Results: `MutateResult = { ok: true, mutationId } | { ok: false, failures }`.
Retries and duplicate delivery are idempotent by mutation id.

A mutation can never write a query-result snapshot; results are computed by the
server only. Writes the server makes outside mutation replay must call
`notifyChannels` so peers wake promptly (the reconcile tick is the backstop).

### Topic map: who is told about a write

```ts
const topicMap = defineTopicMap({
  order_lines: { topics: (row) => [`order:${row['order_id']}`] },
});
```

`topics(row, ctx, db?)` names the topics a changed row publishes to;
`subscribeTopics` derives subscriptions from held rows; `rowImage.publish`
can withhold images; `fallbackTopics` covers writes with no image. Write sets
and wake tables are **derived from the SQL**; never hand-declare them.

## Server-only mutations: operations the device cannot perform

Some writes need a server capability or an external effect: changing a
subscription, creating a checkout session, calling any provider. They use the
**same** `defineMutation`, `mutate()` and outcome observation as every other
write; only the execution mode differs, and the two modes cannot be combined
(`execution: 'server'` forbids `run`, `pendingUx`, `constraintErrors`).

```ts
// Shared contract: safe to import into the client.
export const changePlan = defineMutation({
  name: 'changePlan',
  execution: 'server',
  args: z.object({ planId: z.string().min(1) }),
  result: z.object({ planId: z.string(), version: z.number().int() }),
  requiresOnline: true,
  serializeBy: () => 'subscription',
});

export const startCheckout = defineMutation({
  name: 'startCheckout',
  execution: 'server',
  args: z.object({ planId: z.string().min(1) }),
  result: z.object({ sessionId: z.string() }),
  action: { kind: 'open_url', lifetimeMs: 15 * 60_000 },
});
```

```ts
// Server composition: injected capabilities, no client imports.
export const changePlanExecutor = implementMutation(changePlan, {
  authorize: async ({ env }) => requireActiveAccount(env),
  execute: ({ env, operation }, { planId }) =>
    operation.step('change', {
      run: (key) => billing.changePlan(env.accountId, planId, key),
      result: planSummarySchema,
      reconcile: (key) => billing.findChange(key),
    }),
});

export const startCheckoutExecutor = implementMutation(startCheckout, {
  execute: async ({ env, operation }, { planId }) => {
    const session = await operation.step('session', {
      run: (key) => billing.startCheckout(env.accountId, planId, key),
      result: sessionSchema,
      idempotencyWindowMs: PROVIDER_IDEMPOTENCY_WINDOW_MS,
    });
    return requireAction({ sessionId: session.id }, { url: session.url });
  },
});
```

```tsx
// Components: the same engine API as every other write.
const { mutate } = useMutationClient();
const outcome = useMutationOutcome(changePlan);
await mutate(changePlan, { planId });
```

`useMutationOutcome(definition, selection?)` returns
`Accessor<OperationOutcome<Result> | null | undefined>` (`undefined` while local
storage is being read, `null` when no operation of that definition exists). With
no selection it follows the latest local operation of the definition (optionally
narrowed by `scope`, as for `useMutationFeedback`); `{ mutationId }` follows one.
Result and failure types are inferred from the contract.

### Outcome state machine

| Phase | Meaning | Final? |
|---|---|---|
| `queued` | Waiting on this device: not yet accepted by the server (offline, uploading, response lost). While a file is uploading it carries `upload: { sentBytes, totalBytes }` | no |
| `accepted` | The server durably accepted responsibility (`executing` says whether a worker holds it). **Not** a statement about the external effect | no |
| `retrying` | A transient failure, rate limit or unknown outcome is being retried or reconciled, or the executor deliberately continues a long job in another attempt (`reason`: `rate_limited`, `provider_unavailable`, `reconciling`, `continuing`; `attempts`, `retryAtMs`) | no |
| `needs_action` | Completed at its boundary and a user interaction is required; carries the typed `result` and the live `action` (`open_url`, `expiresAtMs`) | yes |
| `expired` | The interaction window closed (clock-derived, so it also holds offline); start again. A device outside the capability audience sees `succeeded` instead, never the URL | yes |
| `succeeded` | Completed at its boundary with the typed `result` | yes |
| `rejected` | A definitive refusal (`code`, `message`): admission, authorization, business precondition, expiry or the provider; nothing was performed by the refused step | yes |
| `unresolved` | The external outcome is unknown and a safe retry cannot be established (`reason`); never repeated automatically | no |

Completion is defined at the operation's own boundary: `startCheckout`
succeeds when the checkout session exists, not when the customer paid; the
payment arrives later through the provider event path and the read queries.

Rules the engine enforces:

- **Identity.** The mutation id is the operation id. Retries and resends reuse
  it; reusing it with different arguments is refused
  (`OPERATION_IDENTITY_CONFLICT`). Arguments are immutable once accepted.
- **Durable acceptance.** Before any external call the server persists the
  authenticated identity, the arguments, a state and an expiry, in the same
  transaction as the receipt that makes the upload idempotent. The upload
  acknowledgement means accepted, nothing more.
- **Steps.** Each external effect is `operation.step(key, effect)` with the
  stable provider idempotency key `${operationId}:${key}`. A completed step
  returns its recorded result; retrying the whole function never repeats it.
  After an unknown outcome the step is reconciled through `effect.reconcile`
  (provider lookup by idempotency key); without one it is retried only inside
  `idempotencyWindowMs`, and past it the operation becomes `unresolved`.
- **Errors.** `rejectOperation(code, message)` is definitive and clears the
  step marker (nothing was performed); `retryOperation(reason, retryAfterMs, message)`
  is a provider "not performed" (rate limit, unavailable); `leaveOperationUnresolved`
  stops retries; any other thrown error is an unknown outcome and is reconciled
  with backoff, then left `unresolved` after a bounded number of attempts.
- **Long jobs.** An attempt is bounded (25 s). Work that needs more is written
  as numbered steps (`slice:0`, `slice:1`, …) whose results are small
  checkpoints; the executor reads the injected clock between steps and throws
  `continueOperation(message)` before the budget runs out. The operation becomes
  `retrying` with reason `continuing`, is due at once, and the next attempt
  replays the recorded checkpoints and runs the next slice. A continuation is
  not a failure and does not count towards the unknown-outcome budget.
- **Workers.** A lease fence (`lease_owner`) makes completion a compare-and-set,
  so an attempt that overlaps after a lease expiry cannot overwrite the result;
  both attempts use the same idempotency keys, so the provider collapses them.
  Operations sharing a `serializeBy` key run strictly in acceptance order; an
  `unresolved` operation blocks later operations on the same resource until it
  is resolved; unrelated operations are never delayed.
- **Delayed execution.** Before the first effect of an operation the worker
  rechecks the expiry (`expiresAfterMs`, counted from the client creation time
  clamped to the server clock, default 24 h, at most 30 days), the application
  mutation authorization and the implementation's `authorize`. Once an effect
  has started, completion is not re-gated; a refusal then would strand it.
- **Admission.** `requiresOnline: true` refuses offline instead of queueing
  (admission policy only: it does not prove the provider is reachable or that
  the outcome cannot be ambiguous). Otherwise the request queues offline,
  uploads when it can, and is rechecked by the server at execution time.
- **Capabilities.** `action` declares an expiring user-interaction output.
  The URL is stored only on the operation row and is returned only while
  unexpired and only to the audience (`device` by default, or `account`); the
  worker scrubs expired values. Observing a persisted outcome never repeats a
  business effect and never opens a page: opening is a UI effect owned by the
  caller (through the platform adapter), keyed by mutation id.

## Binary blobs: files as mutation arguments

A mutation that needs bytes (a CSV, an image) takes a **`BlobRef`** in its
arguments. The bytes never travel inside a mutation and a feature never
builds an upload request: the engine stages the bytes on the device, uploads
them in chunks through its own transport, and submits the mutation only when
every referenced file is complete on the server.

```ts
// Shared contract: the field declares its bounds.
export const importPuzzles = defineMutation({
  name: 'importPuzzles',
  execution: 'server',
  args: z.object({
    filename: z.string().min(1),
    file: z.custom<BlobRef>().superRefine(
      blobField({ maxBytes: 512 * 1024 * 1024, contentTypes: ['text/csv'] })
    ),
  }),
  result: z.object({ rows: z.number().int() }),
  requiresOnline: true,
});
```

```ts
// Server composition: the executor reads the bytes through its context.
export const importPuzzlesExecutor = implementMutation(importPuzzles, {
  async execute({ blobs }, { file }) {
    const stream = await blobs.open(file);
    return { rows: await countRows(stream) };
  },
});
```

```tsx
// Component: stage, submit, observe.
const engine = useSyncEngine();
const { mutate } = useMutationClient();
const outcome = useMutationOutcome(importPuzzles);
const file = await engine.blobs.put(picked, { contentType: 'text/csv' });
await mutate(importPuzzles, { filename: picked.name, file });
// outcome(): { phase: 'queued', upload: { sentBytes, totalBytes } } -> accepted -> succeeded
```

| Piece | Contract |
|---|---|
| `BlobRef` | `{ id, size, contentType, sha256 }`. `sha256` is the tree digest: SHA-256 over the ordered per-chunk SHA-256 digests followed by the size (8 bytes big-endian); `treeDigestOfBytes` computes it. Produced only by `engine.blobs.put`; any object with exactly these four valid fields inside mutation arguments is treated as a reference |
| `blobField({ maxBytes, contentTypes })` | Refinement for a `z.custom<BlobRef>()` argument. A reference outside the bounds fails on the device and on the server with `blob_too_large` or `blob_type` |
| `engine.blobs.put(bytes \| Blob \| ReadableStream, { contentType })` | Hashes and persists chunks in the device database (the store that holds the mutation queue) and resolves with the `BlobRef` once they are durable. It does not wait for the network. An empty or oversized source is refused (`blob_empty`, `blob_too_large`, `blob_quota`) |
| `mutate(def, args)` | Refuses with `blob_missing` when a reference was not staged on this device, and with `INVALID_ARGS` when the mutation is not `execution: 'server'` |
| `ExecuteCtx.blobs` | `open(ref, range?)` (stream) and `bytes(ref, range?)`; `range` is `{ offset, length }`, validated against the file and at most 32 MiB (`blob_range` rejection). Only references recorded for that operation can be read |
| `engine.cancelUnacceptedMutation(mutationId)` | Discards a queued `execution: 'server'` mutation the server has not yet been sent, and releases its staged files, so nothing is uploaded or executed for it. Resolves `'cancelled'`, or `'not_cancellable'` when the request has left the device (in flight or acknowledged), is unknown or already settled, or is not a server mutation; a request that was already sent still runs to its outcome |
| Outcome | `queued` carries `upload` progress while bytes are being sent, with `interrupted: true` while the latest attempt to send the files or the request failed and the engine is waiting to retry (going offline is not an interruption). Refusals arrive as `rejected` with the blob code |

Refusal codes: `blob_missing` (unknown, unfinished, expired, another actor's, or a
reference that does not match the stored file), `blob_too_large`, `blob_type`,
`blob_quota`, `blob_conflict`, `blob_corrupt`, `blob_incomplete`, `blob_empty`; and
`blob_range` for an invalid executor read range.

Lifecycle and limits are in the [server design document](../sync-engine-server-ts/README.md#binary-blobs);
the device side is in the [client README](../sync-engine-client-ts/README.md#binary-blobs).
A file is owned by the actor that uploaded it and only that actor's
mutations may reference it. The same file may be referenced by several
mutations and is uploaded once.

## Observing data: the consumer API

```tsx
const record = createQuery(salesTotal, () => ({ storeId: storeId() }));
const lines = createQuery(orderLines, () => ({ orderId: orderId() }));
```

`createQuery(definition, params)` returns `Accessor<QueryState<Value>>`.
`Value` is inferred from the result schema (or is `readonly Row[]` for a
readable entity). Params are typed and validated. Reactive param changes
switch scopes; components of the same `(definition, params)` share one
subscription and one local read. The legacy form `createQuery(() => sql...)`
(ad-hoc local SQL) returns `{ rows, isLoading }`.

```ts
type QueryState<R> =
  | { availability: 'reading' }                         // local storage not answered yet; never the network
  | { availability: 'not_downloaded'; sync: SyncState } // never completed here, or evicted
  | { availability: 'denied' }                          // server denied; cached value is gone
  | { availability: 'available'; value: R; freshness: Freshness; sync: SyncState; pendingWrites: number };

type Freshness = { validatedAtMs: number; ageMs: number; sourceAsOfMs: number | null; status: 'fresh' | 'stale' };
type SyncState =
  | { kind: 'synced' } | { kind: 'refreshing' } | { kind: 'offline' }
  | { kind: 'retrying'; retryAfterMs: number }
  | { kind: 'failed'; reason: 'incompatible' | 'invalid' | 'error' };
```

Promises to the UI: `available` includes legitimate `0`, `null` and empty
collections; `not_downloaded` is never rendered as zero or empty; a refresh,
disconnect, retry or staleness flip changes `sync`/`freshness` but never turns
`available` into `reading` or `not_downloaded`; `pendingWrites` is reported
beside the authoritative value and never folded into it. Show `reading` as
nothing or a layout-stable placeholder, `not_downloaded` as a stable truthful
state with the engine downloading, `denied` as unavailable.

Other hooks and context (all in `@pkgs/sync-engine-client-ts`):

| Symbol | Use |
|---|---|
| `SyncEngineProvider`, `useSyncEngine()` | Engine, reactive `status()` (`connection`, `online`, `hasSynced`, `hasEverSynced`, `lastSyncedAtMs`, `lastError`, `upgradeRequired`), `paintReady`, `refreshQueries()` |
| `SyncEnginePaintGateProvider` | Host paint gate (identity match); sync never gates paint |
| `MutationClientProvider`, `useMutationClient()` | `mutate(def, args)`, `drain()` |
| `useMutationFeedback(name, scope?)` | Pending/confirmed/rejected feedback for a mutation |
| `useUnheardRefusals()` | Refusals of `instant` writes not yet shown; `acknowledge(refusal)` |

## Host wiring

### Client

```ts
const engine = await createLocalSyncEngine({
  db, localSchema, mutationRegistry, queryRegistry,
  getMutationEnv, getClientId,
  sessionQueries: [...sessionSpecs, ...prewarmSpecs(queryRegistry, { actorId })],
  postQueries, postMutations,          // from createSyncHttpClient(...)
  push: { queryRegistry, createPubSub, getChannelsCtx, topicMap, rowImageFanout: true },
  isAuthRevoked, deleteDatabase, lifecycle,
  now, timers, createId,               // injected, never ambient
});
```

| Option | Meaning |
|---|---|
| `queryRegistry` | Contracts the engine validates against; independent of `push` (a tab without push still needs it) |
| `sessionQueries` | Scopes held for the engine lifetime (prewarm; `waitForFirstSync` waits on them) |
| `push` | Optional pubsub: topics from `entryChannel`/topic map; `rowImageFanout`; `canSubscribe` filters topics |
| `retention` | Override result retention bounds (tests) |
| `reconcileIntervalMs` | Backstop that revalidates all scopes |
| `enableMutationUpload` | `false` on a tab that does not own the sync lease (it also stops the blob uploader) |
| `blobs` | The blob transport (`createSyncHttpClient(...).blobs`); without it staged files are never uploaded |

`createSyncHttpClient({ getBaseUrl, fetchFn, auth, getFreshAuthToken?, paths?, timers, now })`
supplies `postQueries`/`postMutations` (`/api/query`, `/api/mutations`, header
`x-sync-protocol: 4`). `createSyncEnginePool` keeps one engine per identity
database. A revoked session wipes the identity database; an expired token
refreshes and never wipes.

`SyncEngine` members: `db`, `watch(sql)`, `openQuery(def, params)`,
`connect/disconnect`, `clearLocalData({ reason })`, `waitForFirstSync`,
`refreshQueries`, `subscribeQuery(s)`, `status`, `mutationOutcome`,
`mutationFeedback`, `listRejections`, `unheardRefusals`,
`pendingMutationCount`, `wakeUploads`, `ensurePush`. Do not read framework
tables (`sync_engine_*`); use these.

### Server

`createSyncApp({ resolveAuth, getSql, queries, queryRunners?, mutations, topicMap, pubsub?, rowImageFanout?, now, createId, authorizeMutation?, blobs?, ... })`
mounts `POST /query` and `POST /mutations` (one Hono app), and the blob routes when `blobs` (a `() => BlobStore`) is given. Authentication comes
only from `resolveAuth`; actor identity is never taken from a request body.
`notifyChannels({ pubsub, sql, topics, tables?, now })` announces a server-side
write; `tables` should list what changed so result scopes depending on it wake.

## Wire contract (summary)

`POST /query { queries: [{ name, params, lastHash?, checkpoint?, version?, period? }] }`
(max 64 per batch) returns one response per item:

| Status | Meaning |
|---|---|
| `ok` + `tables` | Entity snapshot, tombstones included |
| `ok` + `result` | `{ value, sources, sourceAsOf, period }` for a result scope, with `checkpoint` and `hash` |
| `not_modified` | Same hash; usable only if the matching payload still exists locally |
| `denied` | Unknown name, bad params, or authorization failed |
| `unsupported` | Result contract version differs; carries `supportedVersion` |
| `retry_later` | Transient, with `retryAfterMs` |

Blob routes are additive and leave the protocol version unchanged:
`PUT /blobs/:id/chunks/:index` (raw bytes, declared size, type and hash in
`x-blob-*` headers, `x-chunk-sha256`), `GET /blobs/:id` (state and received
chunk indexes) and `POST /blobs/:id/complete`. A refusal is `422` with
`{ error: 'blob', code }`.

Protocol v4 is a hard cut: an older client gets `upgrade_required` (its local
database and pending writes are kept). Pushes are an optimization that wakes
scopes; authoritative full snapshots are the correctness path.

## Testing against the API

| Tool | Use |
|---|---|
| `createInMemorySyncEngine` | A fake engine for component tests |
| `openResultWorld()` (`@pkgs/sync-engine-harness-ts/result-world`) | A real server (SQLite) and real engines on virtual time with controllable network and push (`link.offline/hold/release`, `push.deliver/deliverTwice/clearLog`) |
| `exampleSystem` | The deterministic scenario system over the example app (Gherkin steps, property tests, crash points) |
| `result-queries.ts` / `result-runners.ts` (harness) | Compile-checked examples: scalar, summary, grouped series, leaderboard, period, page, readable entity |

## Design checklist

Before proposing an API change:

0. **Where does the data or effect live?** A provider read is a `compose`
   runner behind the same `defineQuery`; a provider change is an
   `execution: 'server'` mutation with durable steps. Never a feature route, a
   fetch hook or a polling loop.

1. **Which kind of data is it?** Records people edit -> entity + mutations.
   Derived or authoritative values (counts, ranks, series) -> result query.
   Tick-rate game state and presence do not belong here (use the Room layer).
2. **One loading pattern.** A new query must reuse `QueryState`; do not add
   another loading flag, fetch hook, endpoint or cache.
3. **Never infer deletion from absence** for entities; results replace a whole
   scope, so absence is fine there.
4. **Authority.** Clients never write trusted aggregates; local pending
   activity is reported beside the value, not blended into it.
5. **Bounds.** Rows, bytes, scopes, subscriptions. Bound the final result, not
   the source rows feeding it.
6. **Time and identity are injected.** No wall clock, randomness or ids from
   the environment; scope identity includes the actor.
7. **Wire changes need a version story:** a new name, a `version` bump with
   `unsupported`, or a protocol bump with `upgrade_required`.
8. **Offline.** State what the user sees for never-downloaded, stale,
   confirmed-empty and denied scopes.
9. **Bytes.** A file is a `BlobRef` argument of an `execution: 'server'`
   mutation, never a feature route or a fetch hook.
10. **Verification.** Express it through the harness (`result-world` or
   `exampleSystem`) with a property or scenario; add a type-level assertion for
   inference.

Deeper material: [design document](../sync-engine-server-ts/README.md)
(protocol, merge, push, failure model, locked decisions),
[client README](../sync-engine-client-ts/README.md) (module map).
