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

Every read is a **query definition** observed through `createQuery`. Every
write is a **mutation**. Nothing in a component touches the network, a cache
key, framework storage or an invalidation call. The device holds the data in
SQLite; the server is the authority.

## Package map

The five logical entrypoints (`client`, `server`, `shared`, `harness`,
`solid`) are spread over these packages. Import from the package that owns the
symbol.

| Package | Holds |
|---|---|
| `@pkgs/sync-engine-shared-ts` | `defineQuery`, `defineMutation`, registries, `defineTopicMap`, mutation types, soft-delete helpers, wire types (`v2`), bounds |
| `@pkgs/sync-engine-results-shared-ts` | Result helpers: `rankEntries`, `topEntries`, `pageOf`, `appendPage`, `wireCount`/`wireScore`/`wireInstant`, `sessionQuery`, `prewarmSpecs`, runner types and registry |
| `@pkgs/sync-engine-server-ts` | `createSyncApp`, `implementQuery`, `notifyChannels`, `pruneMutationArtifacts` |
| `@pkgs/sync-engine-client-ts` | `createLocalSyncEngine`, `createSyncHttpClient`, `createSyncEnginePool`, Solid hooks (`createQuery`, `useSyncEngine`, `useMutationClient`, ...) |
| `@pkgs/sync-engine-snapshots-client-ts` | `QueryState` and its parts, per-scope observation (consumers import the types) |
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
| `enableMutationUpload` | `false` on a tab that does not own the sync lease |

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

`createSyncApp({ resolveAuth, getSql, queries, queryRunners?, mutations, topicMap, pubsub?, rowImageFanout?, now, createId, authorizeMutation?, ... })`
mounts `POST /query` and `POST /mutations` (one Hono app). Authentication comes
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
9. **Verification.** Express it through the harness (`result-world` or
   `exampleSystem`) with a property or scenario; add a type-level assertion for
   inference.

Deeper material: [design document](../sync-engine-server-ts/README.md)
(protocol, merge, push, failure model, locked decisions),
[client README](../sync-engine-client-ts/README.md) (module map).
