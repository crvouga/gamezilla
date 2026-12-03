# `@pkgs/sync-engine`

Local-first sync between **client SQLite** and **server Postgres**.

The single design doc for this package: read it before reviewing or
proposing changes. For API design start with the
[API reference](../sync-engine-shared-ts/README.md). Repo hard rules: [`AGENTS.md`](../../AGENTS.md).

---

## One-sentence mental model

The client is a **replicator**: the server sends **full query snapshots that
include soft-deleted rows**; the client **upserts every row verbatim**, then
**rebases its pending local mutations on top**. Deletion is data
(`deleted_at`), never inferred from absence. Peers learn about each other’s
changes via **pubsub push → (optional row-image apply) or query refetch**.
Snapshots alone define correctness; row-image fanout is a **lossy
optimization**. There is **no peer mutation fanout**.

```text
mutate() ──► local SQL + sync_engine_mutations row ──► POST /mutations ──► Postgres replay
                                                              │
                                                              ▼
                                              post-replay SELECT → push
                                                              │
UI ◄── createQuery(watch) ◄── SQLite ◄── merge(upsert + rebase) ◄─┤
                                         ▲                        │
                                         ├── row images (lossy)   │
                                         └── POST /query refetch ─┘
```

Server-only writes (provider operations) and provider-backed reads use the same
API: see [Server-only operations and external sources](#server-only-operations-and-external-sources).

A second kind of query carries **computed values** instead of rows:
statistics, summaries, grouped series and leaderboards. The server computes
the whole bounded value for one exact scope; the client persists it as one
**query-result snapshot** and replaces it atomically. Result snapshots never
touch domain tables, never imply entity deletion and are read-only to
mutations. The consumer API is the same for both kinds
([Result snapshots](#result-snapshots)).

**This package is not a CRDT, not OT, not a realtime game bus.** Realtime
shared play belongs on a separate realtime host. Sync-engine is the
authoritative **durable domain mirror** (membership, documents, config,
inbox rows, auth entities — whatever the product registers).

**Latency goal:** sub-200ms p95 peer-visible domain writes (device A mutates →
device B's SQLite reflects it) via immediate upload drain + row-image fanout.
**Anti-goal:** sub-50ms shared realtime state stays off this package.

## Design goals (priority order)

When recommending changes, optimize in this order unless the user overrides:

1. **Correctness under partition** — offline mutate + later upload; idempotent
   replay; auth revoke wipes local DB.
2. **Simplicity of the sync model** — fewer tables, fewer wire shapes, fewer
   special cases beat micro-optimized latency.
3. **Local-first UX** — optimistic apply is instant; UI reads SQLite only.
4. **Operability** — CI gates catch policy drift; deterministic harness catches
   races; five public entrypoints only.
5. **Efficiency** — hash/`not_modified`, push table filtering, coalesce,
   single-flight merge, row-image fanout. Secondary to 1–4.

### Tiger Style (safety + bounds)

Adapted from [TigerBeetle Tiger Style](https://github.com/tigerbeetle/tigerbeetle/blob/main/docs/TIGER_STYLE.md). Priority: **correctness → performance → DX**.

| Error class | Handling |
|-------------|----------|
| Programmer / invariant bug (registry, batch lengths we authored, corrupt local queue args) | `assert` from `@pkgs/assert-root-shared-ts` — crash |
| Operating (network, 429, storage full, auth revoke) | `onError`, retry/backoff, wipe |
| Byzantine wire (oversized fanout, unknown push table) | Drop row images; refetch (lossy fanout OK) |
| Domain `MutationError` on rebase | Keep queued; hide optimistic until upload reject |

**Protocol bounds** (`protocol/v2.ts`, mirrored in `queries/shared/bounds.ts`):

| Constant | Value | Enforced emit | Enforced receive |
|----------|------:|---------------|------------------|
| `MAX_QUERY_BATCH` | 64 | `parseQueryBatchBody` | `postQueryBatch` chunks client POST |
| `MAX_QUERY_BODY_BYTES` | 256KiB | route 413 `payload_too_large` | `postQueryBatch` chunks by bytes |
| `MAX_MUTATIONS_BATCH` | 64 | route + parser | upload `LIMIT` + verdict pairing |
| `MAX_MUTATIONS_BODY_BYTES` | 1MiB | route 413 `payload_too_large` | upload splits; one over-cap write is refused locally |
| `MAX_FANOUT_ROWS` / `MAX_FANOUT_BYTES` | 64 / 32KiB | server fanout emit | push receive drops over-cap `rows` |

**Harness invariants** (`queries/shared/tiger-invariants.ts` + `harness/invariants.ts`):
`seq-monotonicity`, `permanent-vs-transient-verdicts`,
`push-seq-monotonic-per-topic`, `checkpoint-monotonic-per-scope`,
`optimistic-markers-healed-after-converge`, `healed-queue-drained`.

Query registry compile-time rules (hard `limit`, no duplicate names, tombstone SQL)
are enforced in `queryRegistry()` / AST capture — not duplicated in the harness list.

**Anti-goal:** cargo-cult Zig (no static-allocation requirement in TS). Hot paths
use `hotAssert()` when per-call validation would dominate.

**Anti-goals:** sub-50ms multi-device domain edits via pubsub (use Room DO);
perfect GC of every row the moment it leaves a query; zero stale locals;
custom per-sub REST sync; peer mutation replay.

---

## Ownership: package vs product

| Owned by `@pkgs/sync-engine` | Owned by product (`@libs/*`, `apps/*`) |
|------------------------------|----------------------------------------|
| Merge / rebase / upload queue | Domain schema (`@libs/runtime` `appSchema`) |
| Query/mutation registries API | Query + mutation **defs** per sub |
| Framework tables + DDL | Topic naming (`user:`, `room:`, …) |
| `createSyncApp` Hono routes | Auth resolution, Postgres client |
| Client engine + Solid hooks | Session query list, paint gate wiring |
| Push apply / optimistic fanout | Pubsub transport adapter |
| Deterministic harness + scenarios | Provider adapters and server implementations |

**Tier rule:** this is a flat `pkgs/` package — **no** product imports
(`@libs/*`, apps). Product topics and schemas live in the host composition
layer; the engine only sees registries + SQL clients + pubsub ports.

---

## Public API (five entrypoints only)

Deep imports under `src/` are **not** public. `package.json` `exports`:

| Import | Role |
|--------|------|
| `@pkgs/sync-engine/client` | Engine (`createLocalSyncEngine`, `createSyncHttpClient`, `createSyncEnginePool`), status and lifecycle types, `SyncEngine.mutationOutcome` / `listRejections` / `unheardRefusals` / `pendingMutationCount`; `useUnheardRefusals` (show and acknowledge refusals of `instant` writes) |
| `@pkgs/sync-engine/server` | `createSyncApp` (`POST /query`, `POST /mutations`; takes `queryRunners` and `executors` beside `queries` and `mutations`), `implementQuery` (server runner of a result contract; `run` snapshot or `compose` external), `implementMutation` (durable executor of an `execution: 'server'` mutation), `createOperationWorker`, `createExternalReads`, `recordExternalEvent` / `processExternalEvents`, `notifyChannels({ pubsub, sql, topics, … })` (allocates pushSeqs, then fire-and-forget publish), `isAuthErrorBody`, `SyncAppAuth`, `pruneMutationArtifacts` |
| `@pkgs/sync-engine/shared` | `defineQuery` / `defineMutation`, registries, `MutationError`, `LIVE_ROW_SQL`, `softDeleteById`, `defineTopicMap`, protocol v4 types + `MAX_*`, result helpers (`rankEntries`, `topEntries`, `pageOf`, `appendPage`, `computedAsOf`, `wireCount`, `wireScore`, `wireInstant`), `sessionQuery` / `prewarmSpecs`, opaque framework migrate, `assertChannelExhaustiveness`, `assertDomainTablesAvoidFrameworkNames` |
| `@pkgs/sync-engine/harness` | `createInMemorySyncEngine`, `SCHEMA_EPOCH`, `createControllableLifecycle`, `withFrameworkMutations` (escape hatch), the example app and `exampleSystem` |
| `@pkgs/sync-engine/solid` | `SyncEngineProvider`, `createQuery` (`create-query`: `createQuery(sql)` for ad-hoc local reads, `createQuery(definition, params)` for synced queries, returning a discriminated `QueryState`), `useSyncEngine`, `MutationClientProvider` / `useMutationClient` (hook-only importers may use `./solid/mutation-client`) |

The result helpers (`rankEntries`, `topEntries`, `pageOf`, `appendPage`,
`wire*`, `sessionQuery` / `prewarmSpecs`, the runner types) are modules of the
narrow package `@pkgs/sync-engine-results-shared-ts`, and the client snapshot
store, state derivation and observer are modules of
`@pkgs/sync-engine-snapshots-client-ts`. They were split out of the shared and
client packages to keep those hubs within the cache-hygiene limits; the five
entrypoints above are unchanged, and the contract (`defineQuery`) stays in
`shared`.

Checked-in symbol lists: [`api-reports/`](./api-reports/); the wire shape
hash is `api-reports/protocol-v2.sha256`. To change a freeze deliberately,
change the surface, rewrite the report, and review it in the PR.

### Contract classes (what you may depend on)

| Class | Promise | Examples |
|-------|---------|----------|
| **Code API** | Five entrypoints; coordinated monorepo refactors OK | `createLocalSyncEngine`, hooks, `createSyncApp`, `notifyChannels` |
| **Wire protocol** | Cross-version freeze (`../sync-engine-shared-ts/src/v2.ts`, `SYNC_PROTOCOL_VERSION = 4`); shape changes need a version bump | `QueryResponse`, mutation batch, `PushMessage`, `MAX_*`, `upgrade_required` |
| **Local domain SQL** | Deliberate local-first contract | Domain tables, `deleted_at`, `LIVE_ROW_SQL`, `useQuery` |
| **Extension** | Domain plug-in vocabulary | `defineQuery` (entity, readable entity, result) / `implementQuery` / `defineMutation`, `defineTopicMap`, `entryChannel`, `MutationEnv`, `constraintErrors`, `pendingUx`, `requiresOnline` |
| **Runtime wiring** | Injected ports | `postQueries` / `postMutations`, pubsub, auth, SQL, lifecycle, `sessionQueries`, `rowImageFanout` |
| **Internal** | Free to change; must not leak | Framework tables, merge/upload, seq alloc, hash algorithms (the wire promises opaque equality only), epoch |

**Do not depend on:** framework table names/shapes, `SCHEMA_EPOCH` (except
via `/harness`), DDL text, `allocateTopicPushSeq*`, `publishPushMessages`,
`runQuery`, `replayMutation`, or deep `src/` imports. Use `mutationOutcome` /
`listRejections` / `unheardRefusals` / `pendingMutationCount` instead of SQL on
framework tables. An `instant` write's refusal reaches no caller: show
`unheardRefusals` and acknowledge each (`acknowledgeWriteRejection`, by
`mutationId`) once the person has seen it, so the server can prune it.

### Refactor-freedom (acceptance for internals rewrites)

These must be possible with zero edits outside `pkgs/sync-engine/src/`:

1. Rename/restructure any framework table or storage layout.
2. Rewrite merge/rebase/subscription/upload from scratch.
3. Swap pubsub transport behind the pubsub port.
4. Change coalescing, batching, retry/backoff, single-flight (wire `MAX_*` bounds still frozen).
5. Change `SCHEMA_EPOCH` mechanics or cache-wipe strategy.
6. Change content-hash / scope-hash **algorithms**.
7. Add a push optimization (optional fields on `PushMessage`) without new required host wiring.

Biome plugins `no-sync-engine-framework-leak.grit`,
`no-sync-engine-terminology.grit` and `no-legacy-writes.grit` guard this in
every package's `lint`.

---

## System boundary map

```text
┌─────────────────────────────────────────────────────────────┐
│ client host (libs/client-app)                                │
│  createAppLocalSyncEngine → createLocalSyncEngine            │
│  sessionQueries + pubsub pushes (rowImageFanout: true)       │
│  useQuery / useMutationClient / SyncEnginePaintGateContext   │
└───────────────────────────┬─────────────────────────────────┘
                            │ POST /api/query, POST /api/mutations
                            │ pubsub pushes (WebSocket)
┌───────────────────────────▼─────────────────────────────────┐
│ API host (libs/server-app)  createSyncApp (/query, /mutations)│
│  runQuery / processMutationsBatch / notifyChannels           │
│  Postgres (domain + sync_engine_mutations_applied + sync_engine_write_rejections)   │
│  product opts rowImageFanout: true                           │
└───────────────────────────┬─────────────────────────────────┘
                            │
        ┌───────────────────┼───────────────────┐
        ▼                   ▼                   ▼
   Realtime host       provider adapters      operation worker
   (shared play)       (webhook ingress)      (external effects)
```

**Wire path layering:** the package Hono app mounts `POST /query` and
`POST /mutations`. The product HTTP client defaults to `/api/query` and
`/api/mutations` (host mount prefix). Both names appear in docs — they are
the same routes at different layers.

**There is no feature REST exception.** Application data, including billing and
third-party data, is read with queries and changed with mutations. HTTP remains
only in the infrastructure transports listed in
[Transport boundaries that remain](#transport-boundaries-that-remain), enforced
by the `data-boundaries` lint. Identity bootstrap writes are **mutations**, not
REST.

---

## Core concepts

### Identity

| Term | Meaning |
|------|---------|
| `actorId` | Authenticated user id (session). Authorizes queries/mutations. |
| `deviceId` | Stable device id. |
| `clientId` | Upload identity; **= deviceId** in the product app. |
| `accountId` | May be null for anon. |
| `MutationEnv.now` | Client wall clock at apply; **pinned to `createdAt` on replay**. |
| `serverNow` | Optional server clock on replay only (staleness checks). |

Auth revoke (`reason: 'revoked'`) → engine disconnects, deletes the identity
SQLite DB, resets status. Expired tokens refresh; they must not wipe.

### Queries (`defineQuery`)

A query is a **named, parameterized, authorized snapshot** of one or more
domain tables (an *entity* query) or of one computed value (a *result* query,
see [Result snapshots](#result-snapshots)). The rest of this section describes
entity queries.

```ts
defineQuery({
  name: 'memberships',
  params: z.object({}), // optional; default empty object
  // hydrates derived from first run() return keys — not authored
  // limit omitted → DEFAULT_QUERY_LIMIT (2000); no inline LIMIT in run SQL
  entryChannel: undefined, // omit → host defaultEntryChannel; false = reconcile-only
  authorize: async (ctx) => ..., // real authz only; deny-anon by default
  run: async (ctx, params) => ({ memberships: rows }),
});
```

**Tombstones on the wire (required):**
- `run` SQL must **select `deleted_at`** and must **not** filter
  `deleted_at IS NULL` (AST-enforced).
- Snapshots include soft-deleted rows so the client can upsert tombstones.
- UI / live client reads **do** filter live rows (`deleted_at IS NULL` or
  `LIVE_ROW_SQL`).

**Wake topics:** held live rows → `defineTopicMap` ∪ `entryChannel` (no hand
`channels` field).

**Scopes:** each `(name, params)` pair hashes to a `scope_hash`
(`sha256(name\0canonicalJson(params))`). Active scopes are refcounted
subscriptions. Checkpoint + content hash live in `sync_engine_scope_meta`.

**Limits:** every query has a hard `limit` field; framework appends
`LIMIT` and truncates via `applyHardLimit`. Unbounded sync is forbidden
(Tiger). Batch bound: max **64** queries per POST.

### Mutations (`defineMutation`)

A mutation is the **only** legal domain write path (client + server).

```ts
defineMutation({
  name: 'removeMembership',
  args: z.object({ ... }),
  requiresOnline: false,
  pendingUx: 'instant',
  constraintErrors: { ... },
  run: async ({ tx, env }, args) => { /* SQL only */ },
});
```

Rules:
- Bodies must **soft-delete** (`UPDATE … SET deleted_at = …`), never
  `DELETE FROM` domain tables. AST capture throws `MutationError`
  `NO_HARD_DELETE` on domain hard deletes at apply **and** replay.
- Use `softDeleteById` / `LIVE_ROW_SQL` from `@pkgs/sync-engine/shared`.
- Write tables, fanout images, and wake topics are **derived**: wrapMutationDb
  classifies SQL, injects `RETURNING *`, feeds `defineTopicMap` (+ optional
  `fallbackTopics` when a table is touched without row images). Caps:
  `MAX_FANOUT_ROWS=64`, `MAX_FANOUT_BYTES=32KiB`.
- Protocol is hard-cut (`SYNC_PROTOCOL_VERSION = 4`); old clients get
  `upgrade_required` (no DB wipe). Pending `sync_engine_mutations` preserve-and-drain
  across the cut (stable wire names).
- Server replay is idempotent via `sync_engine_mutations_applied` (keyed by mutation id).
- Framework mutations (e.g. `acknowledgeWriteRejection`) are merged
  automatically inside `createSyncApp` and `createLocalSyncEngine` (and
  `MutationClientProvider`). Do not call `withFrameworkMutations` in product
  registries.

### Sync engine (client)

`createLocalSyncEngine` owns:
1. Local schema migrate (framework + domain via `@pkgs/db-schema-sqlite`;
   `SCHEMA_EPOCH`)
2. `SubscriptionRuntime` — coalesce → `POST /query` → merge
3. `MutationUploadQueue` — drain `sync_engine_mutations` → `POST /mutations`
4. Optional `attachPush` — pubsub topics from held-row topic-map ∪ entryChannel
5. Table-change bus + `watch` / Solid `useQuery`

**Injected ports** (product or harness): `db`, `postQueries`, `postMutations`,
`getMutationEnv`, `getClientId`, `isAuthRevoked`, `deleteDatabase`, optional
`push`, `lifecycle`, and harness-only `now` / `random` / `timers` / `createId`.

**Session queries vs product paint:**
- `sessionQueries` are held for the engine lifetime; `waitForFirstSync()`
  awaits their first successful sync (harness / `subscribeQueries`).
- Product boot does **not** wait on first-sync. It paints as soon as the
  identity-scoped SQLite engine is open and `connect()` has started session
  watches. `paintReady` is **not** computed inside the engine. Product boot
  provides `SyncEnginePaintGateContext` (default `true`);
  `useSyncEngine().paintReady` reads that context (identity-match gate
  during account switch).

Product session lists and dynamic sub subscriptions are owned by the
host — see app wiring docs. The package only receives `sessionQueries` /
`subscribeQueries` by name.

### Topics (host convention)

Runtime registers `defineTopicMap` plus `defaultEntryChannel`. Typical helpers:

| Helper | Topics |
|--------|--------|
| `userChannels` / `userTopic` | `user:{actorId}` |
| `groupTopic` | `group:{groupId}` |
| `configChannels` | singleton config topic |

Tables that drive held-row subscriptions opt in via `subscribeTopics` on
their topic-map entry. Optimistic row-image filters use optional `rowImage`.

Pushes carry optional `tables` from **AST capture** so the client wakes only
scopes whose derived hydrate tables overlap.

### Channel exhaustiveness

Review channel exhaustiveness when adding queries: every hydrated domain
table should have a topic-map entry (or be reconcile-only with empty `entryChannel`).
Missed `notifyChannels` on non-mutation server writes remains a runtime
footgun for *latency* — prefer mutations / notify; the client reconcile tick
is the safety net so peers do not stay forever-stale.

### `rowImageFanout` defaults (important)

| Surface | Default | Detail |
|---------|---------|-------|
| `createSyncApp({ rowImageFanout })` | **false** | Opt-in |
| Client `push.rowImageFanout` | **false** | Opt-in |
| Product host (`apps/*`) | **true** | Both API + client set true |
| `exampleSystem.run(...)` | **true** | algebra entry |

When off, pushes are wake+refetch only (still correct). When on, contiguous
`pushSeq` + `rows` may apply via `applyRowImages` without updating
`sync_engine_scope_meta.last_hash` (keeps `not_modified` sound).

---

## Tables

### Local SQLite (framework)

| Table | Durable? | Purpose |
|-------|----------|---------|
| `sync_engine_mutations` | yes | Pending upload queue only: `id, name, args, client_id, seq, created_at` |
| `sync_engine_scope_meta` | cache | Per-scope `last_checkpoint`, `last_hash`, `last_active_at` |
| `sync_engine_query_snapshots` | cache | One row per scope that completed: `kind` (`entities` / `result`), `state` (`present` / `denied`), the result payload as canonical JSON, its `hash`, `checkpoint`, `sources`, `period`, `bytes`, `retention`, `validated_at`, `source_as_of`, `last_read_at`. Entity rows carry no payload and only answer "was this scope ever downloaded". Survives unsubscribe; removed by denial, eviction or a cache clear |
| `sync_engine_push_applied` | cache | Per-topic `last_push_seq` push sequence (fanout gap detection) |
| `sync_engine_write_rejections` | cache | Permanent failures (local or synced) |

`seq` = `COALESCE(MAX(seq),0)+1` inside the mutate transaction. Server
idempotency is by **mutation id**, so seq restarts are harmless.

There is no `_row_scopes`, no peer mutation log and no write-epoch barrier
(see [Locked decisions](#locked-require-explicit-user-buy-in-to-reverse)).

`SCHEMA_EPOCH` (`queries/client/local-schema.ts`) bumps wipe **cache** tables
and drop retired tables; durable `sync_engine_mutations` survive epoch wipe semantics carefully (see
`local-schema-migrate.ts`).

Domain tables come from the host’s `LocalDomainSchema.domainSchema` (e.g.
`@libs/runtime` `appSchema`). Managed columns include `deleted_at`.

### Server Postgres (framework)

Applied by package-local `defineTable` schema (`syncEngineServerSchema`) via
`reconcileSyncEnginePostgres`.
Not registered in product `appSchema`:

| Table | Purpose |
|-------|---------|
| `sync_engine_mutations_applied` | Idempotency + audit (`applied` / `rejected`); `id = mutation_id` |
| `sync_engine_write_rejections` | Permanent failures keyed by `client_id` (= device id) |
| `sync_engine_topic_seq` | Per-topic monotonic push sequences (`n`); `id = topic` |
| `sync_engine_operations`, `sync_engine_operation_steps`, `sync_engine_external_events` | Durable server-only operations, their per-effect steps and accepted provider events ([details](#server-tables)) |

`public.sync_engine_mutations` is **dropped**. Uploads are JSON to `POST /mutations`, not
row sync of a `sync_engine_mutations` table.

`pruneMutationArtifacts` deletes old `sync_engine_mutations_applied` + acknowledged
`sync_engine_write_rejections` (ops/scheduled job, not request path).

---

## Wire protocol

### `POST /query` (package) / `POST /api/query` (product client)

```ts
{ queries: Array<{ name, params, lastHash?, checkpoint?, version?, period? }> }  // max 64
→ { responses: QueryResponse[] }
```

`QueryResponse`:

```ts
| { status: 'ok'; checkpoint; hash; tables: Record<string, QueryRow[]> }               // entity snapshot
| { status: 'ok'; checkpoint; hash; result: { value; sources; sourceAsOf; period } }   // result snapshot
| { status: 'unsupported'; supportedVersion }                                           // result contract version skew
| { status: 'retry_later'; code; retryAfterMs }
| { status: 'not_modified' }
| { status: 'denied' }
```

- Unknown name / bad params / authorize fail → `denied`
- Same content hash as `lastHash` → `not_modified` (no merge, no rebase). For a result
  scope the client sends `lastHash` only while its stored payload still hashes to it
- A result request whose `version` differs from the served contract → `unsupported`
- A result request whose `period` differs from the server's current period → `retry_later`
  (`period_mismatch`, 1000 ms) when the client sent `supportsRetryableErrors`
- Auth failure → HTTP 401 `{ error: 'auth', reason: 'expired' | 'revoked' }`
- Bad body → HTTP 400 `{ status: 'denied' }`

**Removed forever (unless redesign):** `mode: 'delta' | 'full'`, `resync`,
`gone`.

### `POST /mutations` (package) / `POST /api/mutations` (product client)

```ts
{ mutations: Array<{ id, name, args /* JSON string */, clientId, seq, createdAt }> }
→ { ok: true, verdicts: Array<applied | rejected>, ackSeq, topicPushSeqs? }
```

Bounds: `MAX_MUTATIONS_BATCH = 64`. Client ack = **delete** local `sync_engine_mutations`
row (applied or rejected). Rejected also writes local `sync_engine_write_rejections`.
Optional `topicPushSeqs` floors the mutating client’s `sync_engine_push_applied` so
own echoed fanout is skipped.

After successful replay, server `notifyChannels` per topic-map topic with a
**strictly monotonic per-topic `pushSeq`** (from `sync_engine_topic_seq`).
When `rowImageFanout` is enabled and AST capture produced row images, the
push may also carry post-replay **row images** (size-capped). Replay + fanout
SELECT + pushSeq allocate share **one Postgres transaction**. Wire envelopes
stay on the current protocol (derivation did not need leaner payloads).

Bad body → 400 `{ error: 'invalid_batch' }`; more than 64 mutations → 413
`{ error: 'batch_too_large' }`; a body over `MAX_MUTATIONS_BODY_BYTES` → 413
`{ error: 'payload_too_large', maxBytes }`, before auth or parsing. The client
splits a batch the server refuses as too large and records a single write that
can never fit as a local refusal with code `payload_too_large`, so it never holds
later writes behind it.

### Pubsub push

```ts
{ pushSeq: string; optimistic?: true; tables?: string[]; rows?: Record<string, QueryRow[]> }
```

`pushSeq` is required and monotonic per topic. Optional `rows` are
server-authored post-replay images (incl. `deleted_at`) — a **lossy
optimization**. `optimistic: true` is a **client-local** pubsub hint before
server replay (`pushSeq: '0'`); apply rows without advancing `sync_engine_push_applied`.
Any dropped, reordered, duplicated, or ignored fanout must degrade to
push → refetch. Snapshots alone define correctness.

**Client `handlePush` order (simplified):**
1. Optimistic → maybe apply rows; do not advance `sync_engine_push_applied`
2. Exact echo (`pushSeq === last`) with rows → apply images (own echo)
3. `pushSeq ≤ last` → drop
4. Table filter → wake overlapping hydrate-table scopes
5. Contiguous next + rows → `applyRowImages` + record seq; else wake refetch
   (pending seq committed after successful sweep)

**Removed forever (unless redesign):** peer **mutation** fanout / pubsub as a
mutation log. Peer-executed mutations diverge under state skew, and
`lastHash`-based `not_modified` cannot detect or repair peer-local divergence.
Row-image fanout is different: peers upsert server facts, never execute.

---

## Client merge algorithm

For each `ok` response (single-flight per DB — `MAX_IN_FLIGHT_POLLS = 1`):

1. Skip if checkpoint ≤ stored `sync_engine_scope_meta.last_checkpoint` (stale).
2. Per table: upsert column intersection **verbatim** (incl. `deleted_at`).
   No tagging, no absence tombstones, no orphan GC.
3. Touch `sync_engine_scope_meta` (`last_checkpoint`, `last_hash`, `last_active_at`).
4. Rebase every pending `sync_engine_mutations` for this `clientId` in `seq` order
   (`env.now` pinned to each row’s `created_at`).
   Throws swallowed → optimistic effect hidden until upload/reject.
5. Emit table-change bus for watches.

`applyRowImages` = same upsert+rebase, **does not** update
`sync_engine_scope_meta.last_hash`.

`detachScope` (unsubscribe / `denied`) = delete `sync_engine_scope_meta` row only.

**Reject semantics:** upload reject deletes the queue row and inserts
`sync_engine_write_rejections`. Domain optimistic rows are **not** auto-reverted on reject
alone — the next successful merge without a pending rebase restores server
truth (see `pending-reject-surfaces-write-rejections` scenario).

**Ack fence:** on any `applied` verdict, `runtime.bumpGenerations()` drops
in-flight pre-replay query sweeps (reject-only batches do not fence).

---

## Subscriptions & push

### `SubscriptionRuntime`

- One coalesce queue (`QUERY_COALESCE_MS = 0` → microtask coalesce)
- One in-flight flush; further wakes queue
- Background (`AppLifecycle`) pauses sweeps; foreground resumes with `wakeAll`
- Safety-net reconcile tick (`QUERY_RECONCILE_INTERVAL_MS`, harness shorter) → `wakeAll`
- Session queries held for engine life; `waitForFirstSync` waits on them
  (harness / `subscribeQueries` — not product paint)

### `attachPush`

- Topics from active query `channels(ctx)`
- **Initial attach** remakes pubsub once (topics subscribed at birth)
- **Membership / topic churn** syncs incrementally (subscribe add / unsubscribe
  remove) — does **not** `close()` the pubsub connection (avoids
  queue wipe during create-after-end peer fanout)
- Topic sync **waits until local `sync_engine_mutations` drain** (membership pending gate)
- After incremental topic add/remove → `wakeAll()` once (restoreNetwork subscribe races)
- Reconnect → `wakeAll()`
- Local writes to subscription-driving tables (`subscribeTopics`) refresh held-row topics
- Optional `bufferOutboundLive` queues optimistic fanout while detached

---

## Soft-delete policy (hard rule)

| Surface | Rule |
|---------|------|
| Domain mutations | `UPDATE … SET deleted_at`; never `DELETE FROM` |
| `defineQuery.run` | **Include** tombstones (`SELECT …, deleted_at`, no live filter) |
| UI / `useQuery` SQL | Filter `deleted_at IS NULL` (or `LIVE_ROW_SQL`) |
| Merge | Upsert `deleted_at` as a normal column |
| Framework tables | Soft-delete too (`defineTable` managed cols); recoverAll on unique-key upsert |

Inbox is slightly different product-wise (`active` flag) but still a sync query;
don’t invent a second delete model without review.

---

## Result snapshots

Statistics, aggregates, leaderboards and other derived data are first-class
synced data. They use the **same** query registry, `POST /query` batching,
authorization, subscription lifecycle, SQLite persistence, reactive
notifications, push wakes and reconcile backstops as entity queries. Only the
payload and its storage differ.

### Entity versus result snapshots

| | Entity snapshot (`defineQuery` with `run`) | Result snapshot (`defineQuery` with `result`) |
|---|---|---|
| Wire payload | `tables`: rows incl. tombstones | `result`: one JSON value + `sources`, `sourceAsOf`, `period` |
| Local storage | Upserted into domain tables, rebased under pending mutations | One `sync_engine_query_snapshots` row, replaced atomically |
| Deletion | Explicit `deleted_at` tombstones; never inferred from absence | A player leaving the top 50 is simply absent from the next value; no entity is touched |
| SQL rules on the server | Select `deleted_at`, never filter on it, no inline `LIMIT`; the engine appends `LIMIT limit+1` | Reads only; may filter live rows, aggregate, and use `LIMIT` for the final result; source rows are never clipped before aggregation or ranking |
| Bound | Hard row `limit` | `maxBytes` (default 64 KiB, hard ceiling `MAX_RESULT_BYTES` = 256 KiB) on the final value |
| Dependencies | `hydrates` = keys of what `run` returns | `sources` = tables the SQL read (inferred) ∪ declared; derived from the query, not from the result rows |
| Mutations | Write through `defineMutation` | None. Results are computed by the server; a client cannot write one |
| Authority | Server rows; local rows can be optimistic | Server computation only. Local pending writes are reported beside the value, never folded into it |
| Wake | Held-row topics ∪ `entryChannel` | `entryChannel(params)` (default entry channel when omitted), independent of the result rows, so an empty result still wakes |

### Public API

The contract is shared and isomorphic; the runner is server-only and reaches
clients only through a lazy server module, so no SQL execution or database
client lands in a client bundle.

```ts
import { defineQuery } from '@pkgs/sync-engine/shared';
import { implementQuery } from '@pkgs/sync-engine/server';
import { createQuery } from '@pkgs/sync-engine/solid';
```

Definitions (the compile-checked originals are
[`result-queries.ts`](../sync-engine-harness-ts/src/result-queries.ts) and
[`result-runners.ts`](../sync-engine-harness-ts/src/result-runners.ts)):

```ts
export const notesTotal = defineQuery({
  name: 'notesTotal',
  result: z.number().int().min(0),
  retention: 'essential',
  entryChannel: () => [NOTES_ALL_TOPIC],
});

export const folderSummary = defineQuery({
  name: 'folderSummary',
  params: z.object({ folderId: z.string().min(1) }),
  result: z.object({ title: z.string().nullable(), records: count, characters: count }),
  entryChannel: () => [NOTES_ALL_TOPIC],
});

export const notesByDay = defineQuery({
  name: 'notesByDay',
  result: z.object({ buckets: z.array(z.object({ day: z.string(), records: count })) }),
});

export const authorLeaderboard = defineQuery({
  name: 'authorLeaderboard',
  params: z.object({ top: z.number().int().min(1).max(100) }),
  result: z.object({ entries: z.array(entry), total: count, me: entry.nullable() }),
});

export const folderNotes = defineQuery({
  name: 'folderNotes',
  params: z.object({ folderId: z.string().min(1) }),
  read: ({ folderId }) => sql<Note>`SELECT id, title, body FROM records
    WHERE folder_id = ${folderId} AND deleted_at IS NULL ORDER BY id`,
  async run({ db }, { folderId }) {
    return { records: await db.query(sql`SELECT id, folder_id, title, body, owner_id, deleted_at
      FROM records WHERE folder_id = ${folderId}`) };
  },
});
```

`folderNotes` is the normal **entity** case: `read` makes it observable with
`createQuery(definition, params)` and gives its rows a type. The four result
definitions need no `run`; their server half is a runner:

```ts
const authorLeaderboardRunner = implementQuery(authorLeaderboard, {
  async run({ db, env }, { top }) {
    const rows = await db.query(sql`SELECT owner_id AS id, COUNT(*) AS score
      FROM records WHERE deleted_at IS NULL GROUP BY owner_id`);
    const ranked = rankEntries(rows.map((r) => ({ id: String(r['id']), score: wireCount(r['score']) })));
    return {
      entries: ranked.slice(0, top),
      total: ranked.length,
      me: ranked.find((entry) => entry.id === env.actorId) ?? null,
    };
  },
});
```

`createSyncApp({ queries, queryRunners: resultRunnerRegistry([...]) })` fails at
startup when a result contract has no runner, a runner has no contract, or a
runner implements a different contract object with the same name.

Consumers use one pattern for every query:

```tsx
const total = createQuery(notesTotal, () => ({}));
const summary = createQuery(folderSummary, () => ({ folderId: folderId() }));
const board = createQuery(authorLeaderboard, () => ({ top: 50 }));
const records = createQuery(folderNotes, () => ({ folderId: folderId() }));
```

Each returns `Accessor<QueryState<Value>>`. `Value` is inferred from the
result schema, or is `readonly Row[]` for a readable entity query. Parameters
are validated against the definition's schema; a wrong type does not compile
and a bad value throws `InvalidQueryParams`.

Components never build cache keys, subscribe, invalidate or touch framework
storage. A reactive parameter change closes the old scope and opens the new one;
consumers of the same `(definition, parameters)` share one subscription, one
sweep and one local watch.

### The state contract

```ts
type QueryState<R> =
  | { availability: 'reading' }                                    // local storage has not answered yet (never the network)
  | { availability: 'not_downloaded'; sync: SyncState }            // this scope has never completed here, or was evicted
  | { availability: 'denied' }                                     // the server denied it; the cached value is gone
  | { availability: 'available'; value: R; freshness: Freshness; sync: SyncState; pendingWrites: number };
```

| Concern | Field | Meaning |
|---|---|---|
| Availability | `availability` | `available` includes a legitimate `0`, `null` or empty collection: a confirmed empty result is persisted. `not_downloaded` is never rendered as zero or empty |
| Result | `value` | The typed value of exactly this scope (parameters, version, period, identity) |
| Freshness | `freshness.validatedAtMs` / `ageMs` / `status` | When the server last confirmed this exact snapshot (`ok` or `not_modified`); `stale` once older than `staleAfterMs` |
| Freshness | `freshness.sourceAsOfMs` | How current the inputs were. `null`: computed from live source tables at validation time. Set when a runner returns `computedAsOf(value, asOfMs)` because its inputs lag (an asynchronously computed aggregate fetched now is not thereby current) |
| Synchronization | `sync` | `synced`, `refreshing`, `offline`, `retrying { retryAfterMs }`, or `failed { reason: 'incompatible' \| 'invalid' \| 'error' }` |
| Pending local activity | `pendingWrites` | Count of unsent writes in the durable queue, reported **beside** the authoritative value. It is not filtered by `sources`, and nothing is folded into the value |

A background refresh, a disconnect, a retry or a staleness flip never turns
`available` into `reading` or `not_downloaded`: `sync` changes, `value` stays.
Staleness is a reason to revalidate, not to discard.

### Availability, offline retention and authorization

- **Cached visits and offline restarts.** The snapshot row is read from SQLite
  as soon as local storage is ready. The first state is `reading` only until
  that local read answers; network synchronization never gates paint.
- **Never downloaded or evicted.** `not_downloaded`. The engine downloads it
  through the normal sweep; the UI shows a stable, truthful "downloading"
  state.
- **Retention.** A definition declares `retention: 'essential' | 'opportunistic'`
  (default `opportunistic`). Unsubscribing never discards a snapshot. After each
  accepted snapshot the engine evicts down to `MAX_RETAINED_RESULT_SCOPES` (128)
  and `MAX_RETAINED_RESULT_BYTES` (4 MiB): least recently read opportunistic
  scopes first, then essential ones only if still over a bound, never a scope
  the runtime currently holds. Page scopes count like any other. Eviction
  touches only `sync_engine_query_snapshots`; it never reaches
  `sync_engine_mutations`, `sync_engine_write_rejections` or domain rows.
- **Prewarming.** `prewarm(identity)` on a definition yields the parameters of a
  scope the host holds for the engine's lifetime (`prewarmSpecs(registry, identity)`),
  exactly like `sessionQueries`; `sessionQuery(def, params)` builds one by
  hand. A definition with a `period` cannot be held for the session.
- **Denial versus unsubscribe.** Unsubscribe keeps the value (retention).
  `denied` replaces the row with a denial marker, removes the payload and
  detaches the scope; delayed responses are dropped by the generation guard
  and the stored checkpoint, so they cannot restore it. A later `ok`
  (permission regained) replaces the marker.
- **Permission changes while disconnected.** The engine can only learn a denial
  by asking. While a device is offline it keeps showing the last value it was
  allowed to have; the first revalidation after reconnect (push, foreground,
  reconcile tick) applies the denial. Revocation of the whole session wipes the
  identity database as before.
- **Identity isolation.** Each identity has its own SQLite database, and the
  authenticated actor id is part of every result scope identity
  (`resultScopeQualifier({ version, period, actorId })`). A response that
  arrives after an account switch lands in a stopped engine or another
  database; it can never be read under another identity.

### Dependencies and live updates

A result can change because of rows that are not in it: a player outside the
top 50 enters it, an empty board gets its first entry, a count changes with no
hydrated row. So wakes are keyed on **source tables**, not on result rows.

- **Derived.** The server records every statement the runner issues and takes
  the tables from the SQL AST, including joins, subqueries in `WHERE`,
  `SELECT` and `FROM`, `EXISTS`, `UNION`, and the sources of common table
  expressions (CTE names are excluded). The set is sent on every `ok` as
  `result.sources`, also when the result is empty, and stored beside the value.
- **Declared.** A definition may add `sources: [...]` for inputs the AST cannot
  see. A statement the parser cannot analyse needs declared sources or the
  engine asserts. Statements that write are refused: results only read.
- **Wake topics.** `entryChannel(params, ctx)` (or the host default) decides
  which topics the scope subscribes to, filtered by `canSubscribe`. The result
  rows play no part, so an empty result is still woken.
- **Push filtering.** A push carries the written tables; scopes whose stored
  `sources` overlap are woken. Unknown sources wake on any push.
- **Row-image fast path.** When row images are applied without a refetch, the
  result scopes that depend on the written tables are still woken. Optimistic
  (client-local, pre-replay) pushes do not wake result scopes, because the
  server cannot reflect them yet.
- **Fences.** A push raises `sync_engine_scope_meta.last_checkpoint` of its
  scopes; a result is also compared with the checkpoint stored in its own
  snapshot row, so an older in-flight response is dropped.
- **Server-originated writes.** Completed matches, corrections, soft deletion
  and permission changes reach clients through the same write and
  `notifyChannels({ topics, tables })` integration as entity writes. Pubsub
  only triggers reconciliation: a lost, duplicated or reordered push never
  prevents convergence, because the full snapshot is the correctness path and
  the reconcile tick, foreground and reconnect wake every scope.
- **Time alone.** A definition may declare `period(nowMs) => { key, endsAtMs }`
  (UTC day, ISO week, season). The period key is part of the scope identity, so
  a cached previous-season board is a different scope and is never shown under
  the new heading; at `endsAtMs` the engine re-keys the scope on the injected
  clock and downloads the new one (`not_downloaded` until it lands). The
  request carries the client's key; a server in another period answers
  `retry_later` (`period_mismatch`). A rolling window uses `staleAfterMs`
  instead: when it elapses the scope is woken for revalidation, and the
  reconcile tick is the final backstop. Both use the injected `Clock` /
  `Timers`.

### Wire protocol, compatibility and schema upgrades

- **Version.** `SYNC_PROTOCOL_VERSION = 4`. The server gate is an equality
  check, so a version-3 client gets HTTP 401 `upgrade_required`; its local
  database and its pending mutations are kept and drain after the update.
- **Shapes.** `QueryRequestItem` gained `version` and `period`;
  `QueryResponse` gained the result form of `ok` and `unsupported`
  ([wire protocol](#wire-protocol)). `hash` covers the value, the sorted
  sources, `sourceAsOf` and `period`.
- **Result schema evolution.** A contract has a `version` (default 1) that is
  part of the scope identity. An additive change that older readers' schema
  still accepts keeps the version. A breaking change bumps `version` (or ships
  a new `name`, as for entity queries). A client on another version is
  answered `unsupported` and reports `sync: failed { reason: 'incompatible' }`
  while its stored snapshot of its own version stays readable; there is no dual
  handler. A payload that fails the result schema or its byte bound on the
  client is not stored (`failed { reason: 'invalid' }`); on the server it is a
  fault (`ResultQueryContractViolation`, HTTP 500) and is never sent.
- **Local schema.** `sync_engine_query_snapshots` is a new cache table. Adding
  it needs no `SCHEMA_EPOCH` bump: the migrate step creates a missing cache
  table and, because the cache shape changed, marks every pending
  `sync_engine_mutations` row `cache_replay_required` and replays it over the
  rebuilt cache. Cache cleanup (`clearLocalData({ reason: 'cache' })`) drops
  and recreates snapshot rows the same way. Pending mutations and the data
  needed to replay them are in durable tables that are never dropped.
- **Hash safety.** `not_modified` is usable only when the matching payload still
  exists locally. A scope's request carries `lastHash` only if the stored value
  parses and re-hashes to the stored hash; after eviction or corruption the
  hash is gone with the payload and the next request downloads in full. A
  `not_modified` that arrives for a payload that has since vanished triggers an
  unconditional refetch.

### Pagination

A page is its own scope (the cursor and size are parameters). Pages of one
ranking carry a `snapshot` token (`snapshotTokenOf(items)`) inside an opaque
cursor (`encodeCursor`). `pageOf({ items, snapshot, cursor, size })` serves the
page for a current cursor and answers `{ kind: 'restart', snapshot }` when the
cursor's snapshot is no longer current. `appendPage(feed, page)` appends only
pages of the same snapshot and returns `null` for a restart or a different
snapshot, so a feed never mixes rankings: the consumer starts again from the
first page. The product chooses the total and "my rank" to come in the same
value as the entries.

### Consistency

- **Server.** All statements of one runner execute in one transaction. On
  Postgres that transaction starts `SET TRANSACTION ISOLATION LEVEL REPEATABLE
  READ READ ONLY`, so entries, total and "my rank" come from the same snapshot.
  Independent queries may represent different committed snapshots; return
  values that must agree from one runner.
- **Client.** The value, its hash, checkpoint, sources, period, retention and
  validation time are one SQLite row written by one transaction together with
  scope bookkeeping and eviction. A reader sees the complete old or the
  complete new snapshot. A failure inside the transaction rolls it back and the
  old snapshot stays.
- **Ranking.** `rankEntries` orders by score, then id, and uses competition
  ranking: tied scores share the best rank of the group (`1, 1, 3`).

### Bounds and normalization

| Bound | Value |
|---|---|
| Result value | `maxBytes` per definition, default 64 KiB (`DEFAULT_RESULT_BYTES`), at most `MAX_RESULT_BYTES` = 256 KiB |
| Retained result scopes / bytes | `MAX_RETAINED_RESULT_SCOPES` = 128 / `MAX_RETAINED_RESULT_BYTES` = 4 MiB (injectable `retention` option for tests) |
| Revalidation | `staleAfterMs`, default 5 minutes (`DEFAULT_RESULT_STALE_AFTER_MS`) |
| Query batch | `MAX_QUERY_BATCH` = 64 as before |

Counts, scores and timestamps are normalized in the runner: `wireCount` (safe
non-negative integer from number / bigint / numeric string, as Postgres returns
`COUNT`), `wireScore`, `wireInstant` (ISO 8601 UTC).

### Evidence

Wire and server behaviour: `tests/result-query*.test.ts`,
`tests/enforce-query-sql.test.ts`, `tests/result-snapshot-consistency.test.ts`
(server package). Pure helpers: `source-tables.test.ts`, `result-*.property.test.ts` (results package) and
`query-state.property.test.ts`, `result-retention.property.test.ts` (snapshots
package). End to end on the
deterministic harness (`@pkgs/sync-engine-harness-ts/result-world`):
`result-snapshots`, `result-latency` and the other `result-*` tests; dialect
agreement on a Postgres dialect: `result-postgres.contract.test.ts`. That test
runs on the in-process Mockingbird Postgres engine, not on a networked
Postgres server.

### Limitations

- A result is recomputed on the server for every revalidation request that
  cannot short-circuit on a push; a runner's cost is not bounded by the engine,
  only its output is.
- Local computation of a statistic from replicated rows is not offered: the
  engine does not record whether an entity scope is a complete copy of its
  source (a truncated snapshot is only reported to the server's `onTruncated`
  hook), so a lifetime total or global rank always comes from a result snapshot.
- `pendingWrites` counts every unsent write, not only those touching a
  result's sources.
- A denial is learned only on revalidation; see authorization above.
- Result scopes for a `period` definition cannot be prewarmed for the session.
- Unknown parameter keys are not rejected at compile time (TypeScript does not
  check excess properties through an accessor's return value); the schema
  strips or rejects them at runtime.
- A readable entity query reports availability from its snapshot row; a scope
  last synchronized before this table existed shows `not_downloaded` until its
  next revalidation writes the row.

---

## Server-only operations and external sources

The engine is the application's single API for reading and changing backend
data, whatever its origin. The consumer vocabulary is unchanged
([API reference](../sync-engine-shared-ts/README.md)): `defineQuery`,
`implementQuery`, `createQuery`, `defineMutation`, `implementMutation`,
`mutate()`, `useMutationOutcome()`. This section is the mechanism and the
promises behind the two extensions: **server-only mutations** (durable external
effects) and **composed result queries** (bounded external reads).

```text
mutate(changePlan) ─► sync_engine_mutations (device) ─► POST /mutations
                                                            │ replay tx: receipt + sync_engine_operations row (accepted)
                                                            ▼
                                  operation worker (leased, outside any tx)
                                  authorize/expiry recheck ► step(provider, idempotency key) ► complete (fenced)
                                                            │ notifyChannels(user:<actor>, sync_engine_operations)
UI ◄ useMutationOutcome ◄ openOperation ◄ syncEngineOperation result scope ◄ POST /query
```

### Server tables

| Table | Purpose |
|---|---|
| `sync_engine_operations` | One row per accepted server-only mutation (`mutation_id` unique): identity (actor, account, device), immutable `args` and `args_hash`, `status`, `attempts`, `next_attempt_at`, lease (`lease_owner`, `lease_until`), `expires_at`, typed `result`, capability (`action`, `action_expires_at`, `action_device_id`), `error_code`/`error_message`, `reason`, `serial_key` |
| `sync_engine_operation_steps` | One row per external effect (`mutation_id`, `step_key` unique): `started` or `done`, idempotency key, attempts, bounded `result` |
| `sync_engine_blobs`, `sync_engine_blob_chunks`, `sync_engine_blob_refs` | Uploaded files, their chunks and the operations that reference them (see [Binary blobs](#binary-blobs)) |
| `sync_engine_external_events` | Accepted provider events (`source`, `event_id` unique): bounded payload, `received` / `processed` / `abandoned`, attempts, backoff, lease |

All of these are framework tables: mutations cannot write them (`READ_ONLY_TABLE`),
they ship in `syncEngineServerSchema` and need no client schema change.

### Acceptance (replay)

A server-only mutation is routed by `replayMutation` through the same receipt,
validation, `authorizeMutation` and rejection handling as every mutation. Instead
of `run` it validates and bounds the arguments (16 KiB), runs the
implementation's `authorize` (SQL reads only), and inserts the operation row
**in the same transaction as the receipt**. Nothing external happens inside the
replay transaction. A duplicate upload returns the stored verdict; the same id
with a different `name` or `args_hash` is refused with
`OPERATION_IDENTITY_CONFLICT` and never overwrites the original. The insert is
`ON CONFLICT DO NOTHING`, so a receipt that outlives a pruned operation row can
not re-accept.

### Execution

`createOperationWorker({ db, mutations, executors, now, createId, timers, workerId, authorize?, notify? })`
exposes `runDue()`. It is driven from three places, so a lost wake never loses
work: an inline bounded run after the accepting upload (host option
`onOperationsAccepted`, at most `INLINE_OPERATION_BUDGET_MS` before the
acknowledgement is sent), the scheduled round (`runScheduledOutboxRound`), and
the harness. The existing outbox is deliberately not used for execution: its
consumers run inside a database transaction, and an external call must not hold
one. What is reused is the pattern (lease column, due time, bounded backoff).

- **Claim.** One `UPDATE ... WHERE id IN (SELECT ... ) AND <eligible>` leases
  due `accepted`/`retrying` rows and expired `running` leases, in acceptance
  order, skipping any row behind an earlier non-final operation with the same
  `serial_key`. The outer predicate makes concurrent claimers disjoint under
  READ COMMITTED.
- **Attempt.** Revalidate (only while no step has started), then run `execute`
  under `attemptTimeoutMs`; the output is parsed against `result` (and
  `MAX_OPERATION_RESULT_BYTES`); `requireAction` becomes `needs_action` with an
  expiry from the contract's `action.lifetimeMs`.
- **Finish.** Compare-and-set on `lease_owner` and `status = running`; a stale
  worker's write affects zero rows and is dropped. Only a successful finish
  notifies.
- **Retry.** `OperationFault` kinds: `rejected` (final), `retry` (`rate_limited`
  or `provider_unavailable`, with the provider's `retryAfterMs` honoured),
  `unresolved` (final, never repeated). Any other error is an unknown outcome:
  backoff `1 s, 5 s, 15 s, 1 min, 5 min`, reconciled through the step, and
  `unresolved` (`unknown_outcome`) after `DEFAULT_UNKNOWN_OUTCOME_ATTEMPTS` (6).
- **Continue.** `continueOperation(message)` (an `OperationFault` kind) ends the
  attempt on purpose, with no failure: the row becomes `retrying` with reason
  `continuing`, due immediately, and `attempts` is decremented back to its value
  before the claim. A deliberate continuation is progress, so it is never an
  unknown outcome and never consumes `DEFAULT_UNKNOWN_OUTCOME_ATTEMPTS`; an
  unknown failure after any number of continuations still gets the full backoff
  and budget. The next attempt starts at the next scheduled round (or the next
  inline run), not within the same call: the pattern is **bounded attempts with
  checkpoints**. An executor that has more work than one attempt should do it as
  a sequence of `operation.step('slice:N', …)` calls whose results are small
  checkpoints, check the injected clock between steps, and throw
  `continueOperation` while there is time budget still unspent but not enough for
  another unit; completed steps return their recorded result without running.
  A step whose effect is idempotent by key should pass
  `reconcile: async () => ({ found: false })` so a crash re-runs it instead of
  waiting out the idempotency window.
- **Steps** (`operation-steps.ts`). The `started` marker is committed before the
  provider call; a result is committed right after. `OperationFault` rejected or
  retry means the provider did not perform the effect, so the marker is cleared.
  Any other failure leaves the marker: the next attempt reconciles (provider
  lookup by idempotency key), or re-sends the same key inside
  `idempotencyWindowMs` (default 24 h), or gives up as `unresolved`
  (`idempotency_window_expired`). A crash after the provider succeeded and
  before the result was recorded therefore never repeats the effect inside the
  window, and never silently repeats it outside it.

Guarantees are deliberately weaker than "exactly once": the provider performs an
effect at most once per idempotency key **while the provider retains the key**,
and the engine records an explicit `unresolved` state when it cannot establish
that. Declare each step's `idempotencyWindowMs` from the provider's documented
retention. Reversing a completed effect (refund, cancellation) is a separate
domain mutation; the engine never compensates automatically, and cancelling an
operation that has not started is a domain rule, not an engine feature.

### Binary blobs

A server-only mutation may take files (`BlobRef` arguments, declared with
`blobField`; contract in the [API reference](../sync-engine-shared-ts/README.md#binary-blobs-files-as-mutation-arguments)).
The bytes go to an injected **`BlobStore`**; metadata, ownership and retention
are SQL.

```text
engine.blobs.put ─► staged chunks (device SQLite) ─► PUT /blobs/:id/chunks/:i (≤3 in flight, retried with backoff)
                                                   ─► POST /blobs/:id/complete (chunk count, sizes and tree digest checked from the rows)
                                                   ─► POST /mutations (only once every referenced file is ready)
                                                         replay tx: receipt + operation row + sync_engine_blob_refs
                                                   ─► worker: ctx.blobs.open(ref) ─► settle ─► prune after the retention window
```

| Table | Purpose |
|---|---|
| `sync_engine_blobs` | One row per file: `blob_id` (unique), owning `actor_id`, declared `size`, `content_type`, `sha256` (the tree digest), `state` (`uploading`, `ready`), `expires_at` |
| `sync_engine_blob_chunks` | One row per received chunk, unique on `(blob_id, chunk_index)`, with its `size` and the `sha256` the server computed from the bytes it received |
| `sync_engine_blob_refs` | `(blob_id, mutation_id)`: which operations reference a file |

`BlobStore` is `putChunk` (idempotent), `open(blobId, { offset, length })` (a
stream of exactly that byte range, or `null` when the file has no chunk there) and
`delete`. `createObjectStoreBlobStore(objects)` stores chunks as
`sync-blobs/<id>/chunk-<n>` objects of exactly 256 KiB (the last one shorter), so a
range maps to chunk keys by arithmetic and any `ObjectStore` (S3, in-memory) works;
the app root composes it over the request's object store, and
`createOperationWorker` takes the same store.

**Tree digest.** `BlobRef.sha256` is not the hash of the whole file. It is
`SHA-256( digest(chunk 0) ‖ digest(chunk 1) ‖ … ‖ size as 8 bytes big-endian )`, where
`digest(chunk)` is the SHA-256 of that chunk's bytes. The device computes it while it
stages the chunks; the server learns each chunk digest from the bytes it received
and recomputes the file digest from the stored rows. No stored byte is read to
complete a file, so completion costs a constant number of rows (at most 8192) and
time independent of the file size.

- **Upload.** The first chunk declares the file (size, type, sha256); every chunk
  repeats the declaration and a conflicting one is refused (`blob_conflict`).
  A chunk must have exactly the length implied by the declared size, and the
  server hashes the bytes it received and compares them with `x-chunk-sha256`
  (`blob_corrupt`: damaged in transit); the digest is stored with the chunk row.
  A chunk that already exists with the same
  hash is accepted without a second store write; with a different hash it is
  refused. `GET /blobs/:id` reports the received indexes, so a client resumes
  after a reload or a lost response by sending only what is missing. Another
  actor's file looks unknown.
- **Completion.** `complete` is idempotent and reads only rows. A missing chunk
  index answers `blob_incomplete` (retryable). If the chunk sizes do not add up to
  the declared size, or the tree digest of the recorded chunk digests differs
  from the declared `sha256` (bytes damaged on the device after they were
  hashed, or a forged reference), the file and its rows are deleted and the
  answer is `blob_corrupt` (permanent). The executor therefore only ever sees
  files whose declared digest matches the chunks that were stored.
- **Acceptance.** In the replay transaction, `claimBlobRefs` requires every
  referenced file to exist, be `ready`, belong to the actor and match the
  reference exactly, and not be expired while unreferenced; otherwise the
  mutation is rejected `blob_missing`. Contract bounds (`blob_too_large`,
  `blob_type`) are checked with the arguments. Accepted references are recorded
  in `sync_engine_blob_refs` in the same transaction as the operation row.
- **Execution.** `ExecuteCtx.blobs.open(ref, range?)` / `bytes(ref, range?)`
  verify the reference against the operation's recorded references; the bytes are
  never available through a feature route. `range` is `{ offset, length }` and is
  validated against the file: integers, `offset >= 0`, `length >= 1`,
  `offset + length <= size` and `length <= MAX_BLOB_RANGE_BYTES` (32 MiB),
  otherwise the operation is rejected with `blob_range`. `bytes(ref)` without a
  range is the whole file and is subject to the same 32 MiB bound; `open(ref)`
  streams the whole file at any size. An executor failure or retry leaves the file
  intact.
- **Retention.** An unreferenced file expires 24 h after its last upload activity.
  A referenced file is kept until every operation referencing it is settled
  (`succeeded`, `rejected`, `needs_action`) plus 24 h; `unresolved` and running
  operations keep it. `pruneBlobs` (called at the end of every
  `createOperationWorker().runDue()` when the worker has a store, so the
  scheduled round drives it) deletes at most 20 files per call: store first,
  then rows, so a failed store delete is retried next round.
- **Stopping before acceptance.** A save the person stops, or gives up because the
  connection failed, is withdrawn on the device with
  `engine.cancelUnacceptedMutation(mutationId)` before the request reaches the
  server, so no operation exists and the executor never runs. Chunks already
  uploaded stay unreferenced and expire with the retention window above. Once the
  server has the request it cannot be recalled: the operation runs to its
  outcome, and an executor that must not publish partial results settles only
  complete work.
- **Limits.** 256 KiB per chunk (the request body cap), 2 GiB per file, 32 files
  and 4 GiB declared per actor (`blob_quota`), 3 concurrent chunk uploads per
  device. Mutation arguments stay at 16 KiB: only the reference is in them.

What is **not** guaranteed: the store performs a write at most once per
`(file, chunk)` only while its row exists; a crash between the store write and
the chunk row means the next attempt writes the same bytes again (harmless, same
key). Completion verifies what the server was sent and recorded, not the bytes at
rest afterwards: durability of stored chunks is the injected store's contract.
The retention window is wall-clock from the injected `now`. Exactly-once
execution of the executor is not claimed: it follows the operation guarantees
above, and a file read twice by two attempts is read twice. The device must stay
open for the upload to progress; there is no background transfer.

### Observation

`syncEngineOperation` is a framework result query (`params: { mutationId }`,
value `OperationWire`), registered beside the product registry by
`withFrameworkQueries` on both sides and implemented by a framework runner that
only returns operations of the authenticated actor. It is an ordinary result
scope: persisted in `sync_engine_query_snapshots`, replaced atomically, woken by
`notifyChannels` on the actor's `user:` topic with `tables: ['sync_engine_operations']`,
re-fetched on reconnect/foreground, and `denied` when the operation is unknown or
not the actor's. `SyncEngine.openOperation(def, selection?)` combines it with the
durable local queue row:

| Local queue row | Operation scope | Outcome |
|---|---|---|
| refusal recorded | any | `rejected` (admission: `OFFLINE`, `INVALID_ARGS`, `OPERATION_IDENTITY_CONFLICT`, ...) |
| pending | any | `queued` |
| acknowledged | not downloaded / reading | `accepted` |
| acknowledged | available | the server state, mapped per the table in the API reference |
| acknowledged | denied | `unresolved` (`unknown_operation`) |

Durability: the queue row survives reload and response loss (the upload is
resent and deduplicated), and the snapshot survives reload and long offline
periods (an observed `needs_action` or `succeeded` reads offline). A result that
was never observed is fetched on first observation. The outcome store is the
server row plus the local snapshot; a Promise is never the record.

### Capabilities and expiry

`action` is the only place a short-lived, sensitive output (checkout or portal
URL) exists. It is stored only in the operation row, returned only while
`now < action_expires_at` and only to the contract's audience, scrubbed by the
worker after expiry, and never copied into replicated domain tables. The client
snapshot may hold it until expiry; the derived phase turns to `expired` at the
expiry instant on the injected clock (timer owned by the observer), so a cached
URL never appears usable after its lifetime, offline or not. Consuming it (open
a page, call an SDK) is a UI effect, performed once in response to the user's
gesture through a narrow platform adapter, and recorded by mutation id; the
engine never performs it and re-observation never repeats it.

### Offline and admission

| Policy | Behaviour |
|---|---|
| `requiresOnline: true` | Refused offline with `OFFLINE` (including a request queued just before connectivity was lost); no server-side promise follows |
| default (queueable) | Queued locally with no optimistic effect, uploaded later, rechecked at execution: authorization, ownership, business preconditions (`authorize`) and expiry (`expiresAfterMs`, default 24 h from creation, max 30 days) |
| accepted | Execution and reconciliation continue with the device disconnected |

Cache cleanup and schema upgrades keep `sync_engine_mutations` and the
write-rejection table (never dropped), so queued server-only mutations still
upload after `clearLocalData({ reason: 'cache' })`; the server receipt and the
operation row (plus steps) are what prevents a repeated effect, and pruning
(`pruneOperations`, 90 days by convention) removes only settled operations while
the receipt keeps deduplicating.

### Composed result queries (external reads)

See the API reference for the shape. Mechanism: `compose` runs without a
snapshot transaction; each `db.query` is validated by `enforceResultSql` (reads
only, sources inferred) and issued directly; `external.read` goes through
`createExternalReads` (injected `now` and `Timers`): a per-process single-flight
map, a bounded LRU of values with their provider `asOfMs`, a per-key failure
backoff that honours a provider `retryAfterMs`, a concurrency cap
(`source_busy`) and a per-read deadline (`source_slow`); a refusal with a usable
stale value serves it, otherwise it becomes `RetryableQueryError`, which the
route turns into `retry_later` for clients that declared support. Keys must
include the authorization scope (the account), because the cache is
process-wide. The whole query has a deadline (`DEFAULT_COMPOSE_TIMEOUT_MS`).
`sourceAsOf` on the wire is the oldest of the `asOfMs` values read and any
`computedAsOf`. One process cache is not shared across instances; data that many
devices read often should be a materialization refreshed by provider events so
the provider is hit per change, not per device per refresh.

Truthful consistency statement: a composed result is **not** a snapshot of the
database and its sources may be older than the validation time; the state says
how old (`freshness.sourceAsOfMs`), and a query that needs a consistent database
snapshot must read a server-owned materialization with a `run` runner.

### Provider events

Provider webhooks are backend ingress adapters, never a client loading pattern.
`recordExternalEvent({ db, now, createId }, { source, eventId, orderKey, payload })`
bounds the payload (64 KiB), dedupes on `(source, eventId)` and answers
`recorded`, `duplicate` or `too_large`; the adapter acknowledges the provider
only after a `recorded`/`duplicate`. `processExternalEvents(deps, source, handler)`
leases due events (`received`, due, unleased), calls the handler and then
records `processed`, defers (`{ kind: 'defer', retryAfterMs }`, for an event that
arrived before its prerequisite exists), or backs off after an error and marks
`abandoned` after 12 attempts. Handlers must be idempotent and must not trust
arrival order: they re-read the provider's current state (or use a
provider-supplied ordering value) and project it; missing deliveries are covered
by the provider's reconciliation reads and the scheduled recheck. After a durable
change the handler invalidates the affected `external.read` keys and calls
`notifyChannels` with the affected `user:` topics and tables, including any
`external:<name>` pseudo-source, which wakes exactly the subscribed scopes.

### Transport boundaries that remain

HTTP stays inside: the engine transport (`/query`, `/mutations`, pubsub), the
authentication bootstrap, provider adapters and ingress, the engine's own blob
routes ([Binary blobs](#binary-blobs): file bytes for a server-only mutation,
whose authorization and durable operation state use this model), operator-facing
observability, the Room boundary for tick-rate play, and package clients that
only call an injected `HttpClient`. The register of every network client and its
category is in [`DATA_ACCESS.md`](../../docs/DATA_ACCESS.md) and is enforced by
`data-boundaries.ts` in every package's `lint`; there is no category for feature
data.

### Protocol and schema compatibility

Wire protocol v4 is unchanged: a server-only mutation uploads as an ordinary
mutation and is acknowledged `applied`; the operation scope is an ordinary
result scope. A server that does not know the name rejects it `UNKNOWN_MUTATION`
(the operation surfaces as `rejected`). New server tables are additive
reconcile-only changes; no client cache epoch bump and no `upgrade_required`.
The `syncEngineOperation` result contract is version 1; changing its wire shape
bumps `version` (clients answer `unsupported` and keep their stored snapshot).

### Bounds and measured cost

Arguments 16 KiB, result 16 KiB, event payload 64 KiB, operation expiry at most
30 days, action lifetime at most 24 h, attempt timeout 25 s, lease 60 s, worker
batch 8, external reads 512 entries / 8 in flight. Statement budget, pinned by
`server-mutation-cost.test.ts`: an idle `runDue` issues at most 2 statements; a
single-step operation costs 7 (scrub, claim, step count, step read, step start,
step complete, finish). Accepting an operation adds one `INSERT` to the replay
transaction. Replicated mutations and result queries take the same code paths as
before; the harness suites, including `sync-performance-workload`, are
unchanged.

### Evidence

`tests/server-mutation-flow`, `server-mutation-recovery`, `server-mutation-api.types`
and `server-mutation-cost` (harness, on `openOperationWorld`: a fake provider with
success, rejection, rate limit, unavailable, lost response, dropped request,
bounded idempotency retention and an event outbox); `external-reads`,
`external-events`, `composed-query-batch` (server); `operation-outcome` (shared).
`server-blob-flow`, `server-blob-recovery`, `server-blob-acceptance` and
`server-blob-api.types` cover files (chunked upload, resume after reload,
duplicate and lost-response chunks, offline, hash mismatch, bounds, ownership,
expiry, double reference, retention and pruning, executor retry, cache clear).
They cover duplicate submission and resend after a lost acknowledgement, racing
workers, overlapping attempts after lease expiry, provider success followed by a
lost response, expired idempotency windows, unknown outcomes, rate limits,
refusals, serialization and two devices, preconditions changing before execution,
offline expiry, the online-only policy, restart (observed offline, unobserved
online), cache clear with queued work, multi-step retries, pruning with a late
resend, identity conflict, provider outage beside unrelated sync, and
duplicate/reordered provider events reaching two subscribed devices.

### Limitations

- The external-read cache is per process; cross-instance sharing needs a
  materialization.
- Operation discovery after the local queue row is gone (another device, wiped
  storage) needs the mutation id; there is no "latest operation of this name"
  server query yet.
- An `unresolved` operation blocks later operations on the same `serializeBy`
  key until it is resolved by reconciliation or an operator; there is no
  automatic compensation.
- The inline run after acceptance is bounded by a budget rather than a platform
  `waitUntil`; the scheduled round is the guaranteed backstop.
- Scrubbing of expired capabilities on the client relies on the expiry-derived
  phase and the next snapshot replacement, not on rewriting the stored value at
  the expiry instant.

---

## Consistency & failure model

| Event | Behavior |
|-------|----------|
| Offline mutate | Applies locally, queues `sync_engine_mutations`, UI updates via watch |
| `requiresOnline` offline | Returns `{ ok: false, code: 'OFFLINE' }`; no queue |
| Local SQLITE_FULL | Returns `{ ok: false, code: 'STORAGE_FULL' }`; txn rolls back; no queue |
| Upload success | Delete queue row; sync gen bump drops in-flight pre-replay sweeps; peers learn via push → query |
| Upload reject | Delete queue row + `sync_engine_write_rejections`; domain rolls back on later merge |
| Merge while pending | Server snapshot applied, then pending mutations re-run |
| Stale snapshot | Checkpoint compare drops it; post-ack gen bump drops in-flight pre-replay sweeps |
| Denied query | Detach scope meta; domain rows remain. A result scope also loses its payload and becomes `denied` |
| Result refresh while offline | The stored result stays `available` with `sync: offline`; revalidation resumes on reconnect |
| Crash or storage failure while replacing a result | The transaction rolls back; the previous complete snapshot stays |
| Auth revoked | Wipe identity DB |
| Auth expired | Refresh; must not wipe |
| Push lost / missed notify | Next reconnect / foreground / reconcile tick / membership wakeAll eventually refetches |
| Partial multi-query batch | Per-response apply; generation guards drop superseded scopes |

**Not provided:** causal multi-device domain locks, exactly-once UI effects.
Optimistic body must not briefly revert to server-old after own ack (lite
soft-ack + generation fence); see
`online-mutate-no-optimistic-body-flicker` /
`delayed-sync-after-ack-no-optimistic-flicker`.

---

## Locked decisions vs open design space

### Locked (require explicit user buy-in to reverse)

- Soft-delete-only domain rows + tombstones on the wire
- Snapshot merge (not delta protocol) as the default truth path
- Result snapshots are the **only** sanctioned exception to "entity rows only on
  the query wire": they replace a whole bounded value per exact scope, are
  server-authoritative and never write domain tables
- Locked: no peer **mutation** fanout / no `_peer_mutations` (row-image fanout is the latency path)
- No `_row_scopes` / absence-as-delete
- No full write-epoch / `acked_epoch` barrier (flicker fix: sync
  `bumpGenerations` on upload ack; ack still deletes the queue row)
- Five public package entrypoints
- Mutations-only domain writes; no feature REST/RPC data path (the infrastructure transports are an enforced, shrink-only ledger)
- External effects execute only in the operation worker, never inside a replay or result transaction, always behind durable steps with stable idempotency keys; the engine never claims exactly-once external execution
- Hard query `limit` required for entity queries; result queries are bounded by `maxBytes`
- pkgs tier cannot import libs/apps

### Open (reasonable improvement territory)

- Local **prune / size policy** for catalogs + old tombstones
- Stronger CI that `defineQuery.run` selects `deleted_at` / omits live filters
- Incremental/delta protocol *if* full snapshots become a measured bottleneck
- Server-side tombstone windows / “deleted since checkpoint” for huge tables
- Clearing stale locals that left a scope without soft-delete (product policy)

### Explicitly rejected for now

- Bringing back `_row_scopes` “just in case”
- Pubsub as a mutation log / CRDT
- Optimistic-only overlays that never write domain tables (would break local
  SQL watches unless rebuilt)
- Per-sub sync engines

---

## Known limitations (improvement candidates)

Ordered by leverage for **simplicity + reliability** (not raw speed). Result-snapshot
limits are listed with [Result snapshots](#result-snapshots).

1. **SQLite growth** — soft-delete + no unsubscribe wipe ⇒ catalogs and
   tombstones accumulate. Need age/size caps or explicit “clear cache” for
   non-durable tables. Highest long-term reliability risk on devices.
2. **Stale live rows outside soft-delete** — if a row leaves a query result
   without `deleted_at` set, it stays live locally. Mitigate with better
   query design (always tombstone membership edges) or accept + filter in UI.
3. **Full snapshot cost** — large catalog / interactions payloads.
   `not_modified` helps when unchanged; first fetch / rating band change is
   heavy. Deltas are a last resort after measuring.
4. **Membership topic sync** — incremental subscribe/unsubscribe (no pubsub
   remake). Waits for pending `sync_engine_mutations` drain; tiny subscribe-race window
   healed by `wakeAll`; true dispose still closes with sessionExpiry 0.
5. **Product paint is local-open** — `waitForFirstSync` still waits on all
   session queries for harness/`subscribeQueries`. Product `paintReady` is an
   identity-match context set once the local engine is mounted, not after
   first-sync.
6. **Rebase swallows errors** — pending mutation that fails against new
   server state stays queued until upload reject; UI may look “stuck”
   optimistic. Product should watch `sync_engine_write_rejections`.
7. **Inbox `active` filter vs tombstones** — inbox may filter `active = true`
   (not a `deleted_at` predicate); remaining product staleness risk if rows
   are soft-deleted without clearing `active`.
8. **Prune retention window** — `pruneMutationArtifacts` prunes acknowledged
   `sync_engine_write_rejections` only; applied mutation ids stay in
    `sync_engine_mutations_applied` so late retries remain idempotent (pinned by
    `late-retry-after-prune-idempotent`).
9. **Server DDL before client writers** — mixed app versions are safe for
    **reads** via column-intersect merge (extra server columns ignored; local-only
    columns not clobbered). Clients that **write** a new column/table before the
    server has migrated that DDL will fail upload (infra retry / no wipe). Ship
    server migrate first; pinned by `client-ahead-column-mutation-no-wipe`.
10. **Malformed mutation `args` JSON** — permanent `INVALID_ARGS` reject (not an
    infra retry storm).

---

## Complexity hotspots (edit carefully)

| Area | Path | Why it’s sharp |
|------|------|----------------|
| Merge | `client/merge.ts` | Single-flight + checkpoint + upsert + rebase; correctness core |
| Subscriptions | `client/subscription-runtime.ts` | Coalesce, generation guards, lifecycle, session refs |
| Push attach | `client/attach-push.ts` | Incremental topic sync vs membership ctx races |
| Push handle | `client/attach-push-handle.ts` | Optimistic / echo / contiguous / wake fallback |
| Replay | `mutations/server/replay-mutation.ts` | Idempotency + rejection recording + constraint mapping |
| Mutations route | `server/sync-app-mutations-route.ts` | Replay + fanout SELECT + pushSeq in one txn |
| Local migrate | `client/local-schema-migrate.ts` | Epoch wipe vs durable queue |
| Product topics | `defineTopicMap` / `entryChannel` | Wrong map ⇒ silent staleness |

Prefer deleting machinery over adding flags. If a proposal adds a table or wire
status, it needs a stronger justification than “might be useful.”

---

## Performance characteristics (current)

- Query HTTP: batched, max 64 per POST; 1 in-flight batch per client runtime
- Mutation HTTP: batched, max 64; upload wake is sticky-immediate (100ms idle is backstop only) / error 2s
- Coalesce: microtask (0 ms) — bursts collapse without timer delay
- Cache hit: content hash → `not_modified` (empty body)
- Merge: column-intersect upsert per row (not bulk COPY)
- Watches: table-change bus; SQL re-run on overlapping table names
- Pushes: required per-topic monotonic pushSeq; optional row images
  (`MAX_FANOUT_ROWS` / `MAX_FANOUT_BYTES`); table-filtered scope wake; reconnect full wakeAll
- Peer-visible latency budget (happy path): immediate drain + replay/publish +
  pubsub hop &lt; 200ms p95 simulated

Measure before proposing deltas, indexes, or parallel in-flight polls.
Raising `MAX_IN_FLIGHT_POLLS` re-opens merge races unless merge stays
single-flight (it does) — mainly HTTP/server load then.

---

## Schema & versioning

- **Domain schema:** `@libs/runtime` `defineTable` / `registerTables` / `appSchema`; local reconcile via
  `@pkgs/db-schema-sqlite`; Postgres reconcile is separate.
- **Framework local:** package-local `syncEngineLocalSchema` via `reconcileSqliteSchema`; `SCHEMA_EPOCH`
  in `queries/client/local-schema.ts`.
- **Framework server:** `syncEngineServerSchema` via `reconcileSyncEnginePostgres`.
- **Query/mutation wire names:** breaking changes ship as a new `name`
  (e.g. `joinSpaceV2`). Protocol cutover for clients is `upgrade_required`
  (no wipe) + pending-queue preserve-and-drain. No dual handlers for old
  wire versions.
- **Cache clear:** `clearLocalData({ reason: 'cache' })` drops cache tables and
  recreates schema; durable `sync_engine_mutations` policy follows migrate helpers.
  `{ reason: 'revoked' }` is the auth-wipe path.

---

## Directory map

```text
pkgs/sync-engine/src/
  client/           # engine, merge, subscriptions, push, HTTP, pool
  solid/            # Solid bindings
  mutations/        # defineMutation, client queue, server replay
  queries/          # defineQuery, runQuery, local schema, sql-watch, bounds
  protocol/         # frozen wire shapes
  sql-ast/          # AST capture (write sets, tombstone rules)
  server/           # createSyncApp, routes, notifyChannels
  shared/           # framework DDL, channel exhaustiveness, push types
  harness/          # deterministic multi-client simulation + example app
tests/
  *.test.ts         # contracts and properties
  steps/, quint/    # specs/sync-engine bindings
```

---

## Solid hooks (client)

| Hook / API | Use |
|------------|-----|
| `useSyncEngine()` | Reactive status + `paintReady` (from paint context) + methods |
| `useSyncEngineInstance()` | Stable engine (effects/providers) |
| `createQuery(sql)` | Live SQLite watch of an ad-hoc local read: `{ rows, isLoading }` |
| `createQuery(definition, params)` | Synced query (entity with `read`, or result): `Accessor<QueryState<Value>>`; see [Result snapshots](#result-snapshots) |
| `useMutationClient()` | `mutate(def, args)` |
| `SyncEnginePaintGateContext` | Product sets identity-match gate |
| `createSyncEnginePool` | Multi-identity engine pool (account switch) |

Mutation UX is the product's (see `AGENTS.md` § "Mutation UX").

---

## Testing

Policy: [`README.md`](../../README.md#correctness-machinery); spec rules:
[`specs/README.md`](../../specs/README.md).

| Suite | Path | Role |
|-------|------|------|
| Behavior (Gherkin) | `specs/sync-engine/*.feature` | What people observe on the example app; steps in `../sync-engine-harness-ts/tests/steps` over `@pkgs/sync-engine/harness` ([`STEPS_CATALOG.md`](./STEPS_CATALOG.md)) |
| Model (Quint) | `specs/sync-engine/note-replication.qnt` | Replication rules under any interleaving of edits, offline, network and storage faults, crashes, app updates and server-side writes; binding in `../sync-engine-harness-ts/tests/quint` |
| Contract / property | `tests/*.test.ts`, `tests/*.property.test.ts` | Wire and storage contracts (hard delete, mutation authorization, not-modified queries, managed columns, topic maps) |

```bash
bun run --filter @pkgs/sync-engine test        # contracts
bun run --filter @pkgs/sync-engine-harness-ts test:spec   # features + the Quint model
bun run spec specs/sync-engine/note-replication.qnt
```

When the product and the model disagree, the failing trace prints the step,
the differing variables and the harness calls; decide which is wrong — never
loosen `observe`.

### Deterministic harness

`src/harness/` (exported as `./harness`) is a `@pkgs/harness-root-shared-ts` system,
`exampleSystem`, over the one example app (`src/harness/example-app/`). One
seed gives one timeline: a seeded RNG drives a virtual clock, scheduler and
network (delay, loss, reorder, replay, partition) between a harness server
(`:memory:` SQLite + framework DDL), a pubsub broker and real
`createLocalSyncEngine` clients. Not simulated: disk bitflips, a real transport, the
Worker runtime; the harness server uses the SQLite dialect.

The action pool (`harness/scenario/`) covers domain and server-side writes,
the connectivity triad, network faults, boundary crash arms, HTTP / publish
faults, crashes, restarts, cache clears, clock skew and storage pressure.
Tests assert live domain rows only — never framework tables.

**Connectivity triad (do not conflate):**

| Action | Layer | Use when |
|-----|-------|----------|
| `online` | AppLifecycle intent | `requiresOnline` gate; queue while offline |
| `disconnect` / `connect` | Engine session | Stop/start upload runtime + push attach |
| `net` (`sync` / `live` / `all` traffic) | Network reality | Partition, hold, packet loss |

Live traffic is unreliable by design: assert convergence, not push order.

---

## Invariants / non-goals (do not “fix” these)

1. No domain hard deletes — soft-delete only.
2. No peer mutation replay — realtime = Room DO. Row-image fanout (server
   facts only) is allowed as a lossy optimization; snapshots define correctness.
3. Fanout messages may be lost, reordered, duplicated, or ignored at any time
   without affecting convergence.
4. Fanout row images are produced from post-replay reads only, never from
   mutation args or peer-executed logic.
5. No `_row_scopes` / multi-scope absence GC.
6. No full write-epoch / `acked_epoch` barrier — ack deletes queue row;
   flicker is prevented by sync generation fence on ack.
7. No delta / resync / gone **query** wire shapes. `POST /query` answers `ok`
   (entity or result snapshot), `not_modified`, `denied`, `retry_later` or
   `unsupported`; a result snapshot is always complete for its scope.
8. No feature REST/RPC for application data (infrastructure transports only; see the register in `DATA_ACCESS.md`).
9. No deep public imports — five entrypoints only.
10. No pkgs → libs/apps imports.
11. Actor identity comes from session auth only (never trust client-supplied
    actor for authorization).

---

## How to evaluate a design proposal

Agents recommending changes should answer:

1. **Which locked decision does this touch?** If any, call it out explicitly.
2. **Does it add a table, wire status, or code path?** Justify vs deleting
   something instead.
3. **What failure mode does it fix?** Partition, revoke, reject, large DB,
   flicker, wrong topic, etc.
4. **What new failure mode does it introduce?**
5. **Can CI enforce the new rule?** (prefer gates over comments)
6. **Does product UI SQL still make sense?** (live filters, paint gate)
7. **Is Room DO the right place instead?** (realtime play / presence)
8. **Which surface’s `rowImageFanout` default changes?** (package false /
   product true / harness true — do not conflate)
9. **Does a scenario already cover it?** Prefer extending harness over new
   production flags.

Good proposals usually: prune policy, CI for query tombstone contract,
measure snapshot sizes, improve rejection UX.
Suspicious proposals usually: restore peer fanout, restore `_row_scopes`, add
delta mode “for completeness,” raise in-flight polls without evidence.

---

## Common pitfalls

- Filtering `deleted_at IS NULL` inside `defineQuery.run` → tombstones never
  sync → stale live rows after soft-delete.
- Forgetting `deleted_at` in SELECT → upsert won’t update deletion state.
- UI query missing live filter → soft-deleted rows appear in UI.
- Domain write outside mutations without `notifyChannels` → peers briefly
  stale until reconcile tick / foreground / reconnect (prefer notify for
  fast path; tick is the safety net).
- `DELETE FROM` in a mutation → `NO_HARD_DELETE`.
- Expecting unsubscribe to wipe domain rows → only `sync_engine_scope_meta` clears.
- Expecting reject alone to revert domain rows → need a subsequent merge.
- Expecting multi-device domain edits &lt;100ms → use Room DO.
- Importing `@pkgs/sync-engine/src/...` → not public.
- Hand-declaring write sets or wake topics — derive from AST capture + topic map.
- Assuming package `rowImageFanout` defaults on — product opts in; package
  defaults off.
- Reintroducing boot vs shell subscription special cases without measuring
  paint cost.
- Conflating `checkpoint` / `pushSeq` / mutation `seq` (see Sequences below).

---

## Glossary

| Term | Definition |
|------|------------|
| Scope | One subscribed `(queryName, params)` identity (`scope_hash`) |
| Session queries | Scopes held for engine lifetime; `waitForFirstSync` waits on them (tests/harness) |
| Paint gate | Product `SyncEnginePaintGateContext` after local SQLite open |
| Tombstone | Domain row with `deleted_at` set; still synced |
| Push | Pubsub message that wakes overlapping query scopes (formerly 'nudge') |
| Row-image fanout | Lossy optional `rows` on push; snapshots remain truth |
| Optimistic fanout | Client pubsub hint (`optimistic: true`) before server replay |
| Replay | Server re-executes mutation SQL idempotently |
| Rebase | Client re-runs pending mutation SQL after a merge |
| Durable / cache | Local tables that survive vs wipe on epoch/cache clear |

### Sequences

Three distinct monotonic sequences — do not conflate them:

| Name | Scope | Where |
|------|-------|-------|
| `checkpoint` | Per **scope** (query snapshot version) | `sync_engine_scope_meta.last_checkpoint`, `POST /query` request/response |
| `pushSeq` | Per **topic** (push counter) | `sync_engine_topic_seq.n`, `PushMessage.pushSeq`, `sync_engine_push_applied.last_push_seq`, `topicPushSeqs` |
| `seq` | Per **client** (mutation upload order) | `sync_engine_mutations.seq`, upload wire `seq` / `ackSeq` |

---

## Related code

- Client host wiring: `libs/app-root-client-ts/src/create-local-sync-engine.ts`
- API host wiring: `libs/app-root-server-ts/src/sync-app.ts`
- Topic helpers: `libs/sub-shared-ts/src/sync.ts`
- Domain schema: `libs/runtime-shared-ts/src/app-schema.ts`
