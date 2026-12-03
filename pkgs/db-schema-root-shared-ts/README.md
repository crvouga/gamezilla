# `@pkgs/db-schema`

Declarative domain schema with **safe reconciliation** for Postgres (server) and
SQLite (client). Product code declares tables once via `defineTable` /
`registerTables`. Dialect packages bring a live database in line with
`reconcilePostgresSchema` / `reconcileSqliteSchema`.

## Safety model

```
declared schema  +  introspected catalog
        ↓
   classifyDelta  (drift ⇒ refuse, zero statements)
        ↓
   plan over a closed operation set
        ↓
   simulatePlan → sealPlan  (applicable, convergent, permitted by the engine)
        ↓
   execute the sealed plan in one transaction, under one advisory lock
```

The planners are pure. The only thing a driver will execute is a **sealed
plan**: `sealPlan` replays every operation against a model of the catalog and
refuses the plan unless each one is applicable and the result satisfies the
declaration. There is no force flag, no raw SQL entry point and no way to
construct a plan by hand (`assertSealedPlan`).

The operation set is closed and small:

|Operation|Postgres|SQLite|Why it is safe|
| --- | --- | --- | --- |
|`create_table`, `create_unique_index`|✓|✓|The table is new, so no older application or row can violate the constraint.|
|`add_column`|✓|✓|Always nullable; older applications never write it.|
|`backfill`|✓|✓|Only a column added by the same plan, only `NULL` cells, only a closed expression (`backfill-expression.ts`).|
|`create_index`|✓|✓|Non-unique, fingerprint-named, performance only.|
|`drop_invalid_index`|✓|—|Only a failed concurrent build; a valid index is never dropped.|
|`drop_not_null`, `widen_integer`, `drop_default`|✓|—|Lossless relaxations of legacy Postgres shapes.|

Everything else — dropping or renaming tables and columns, changing a type,
adding a NOT NULL column, changing defaults or collations, adding uniqueness to
an existing table, rebuilding a table — is **unrepresentable**, not merely
refused. Undeclared columns are drift on Postgres (an older build must never act
on a newer schema) and are preserved on SQLite (a client keeps its data).

Proofs, the protocol model, the assurance case and what is only tested:
[`@pkgs/db-schema-root-harness-ts` formal README](../db-schema-root-harness-ts/README.md).

## Portable objects

Supported: tables, columns, indexes, and unique indexes on tables the plan creates.

**Out of scope** (reconcile does not emit them): checks, foreign keys,
views, enums, generated columns, triggers, functions, extensions, partitions,
sequences. Declaring a non-synced infra table still uses the same `defineTable`
API, but the portable-object layer above is intentionally absent.

This asymmetry is deliberate: a local-first client holds a *cache* plus an upload
queue, so any constraint the client cannot enforce would silently diverge from
the server. Constraints belong where they can be enforced on both sides — in
mutation validation.

## Types

Logical tokens: `uuid | text | integer | boolean | timestamp | json` plus
`real | blob | numeric | date`. Product `appSchema` is restricted to the six
portable tokens by `assertProductSchema` (called from
[`libs/runtime-shared-ts/src/app-schema.ts`](../../libs/runtime-shared-ts/src/app-schema.ts)).
Physical overrides (`postgres: 'int4'`, `sqlite: 'BLOB'`) are allowlisted and
participate in drift comparison; they are rejected in `appSchema`.

Managed implicits on every table: `id`, `created_at`, `updated_at`,
`deleted_at` (no engine `DEFAULT now()` / `gen_random_uuid()`).

## Identifiers

All table/column/index **names** must be `snake_case` (lowercase start; letters,
digits, underscore; no `__`; no trailing `_`; ≤63 UTF-8 bytes). Reserved SQL
keywords (`table`, `index`, `user`, …) are rejected. Tombstone **notes** are data.

## Schema evolution gate

An older client must keep working. Every schema change therefore has to pass
`diffSnapshots`:

|Rule|Severity|
| --- | --- |
|`table-removed` / `column-removed` without a tombstone|fatal|
|`column-type-changed`|fatal|
|`retired-column-type-changed`|fatal|
|`retired-entry-removed` (tombstones are permanent)|fatal|
|`unique-index-added` on a table that already existed (rows or older applications may violate it)|fatal|
|`physical-override-added` (narrows portability)|warning|

Two committed artifacts enforce it through package-owned Turbo tasks in the Verify workflow:

- [`libs/runtime-server-ts/schema-snapshot.json`](../../libs/runtime-server-ts/schema-snapshot.json) +
  `bun run --filter @libs/runtime-server-ts verify:schema-evolution` — the committed
  snapshot must equal `appSchema.snapshot()`, and the change must be a legal
  evolution of the snapshot on the comparison ref (`origin/main` / `PR_BASE`).
  Regenerate with `bun run --filter @libs/runtime-server-ts schema:snapshot`, which refuses
  to write an illegal evolution.
- `apps/product-api-ts/contract-manifest.json` +
  `apps/product-api-ts/tests/contract-manifest.test.ts` — the query/mutation **name set
  is append-only**. Renaming one silently deletes every offline client's queued
  writes (`UNKNOWN_MUTATION` ⇒ permanent rejection ⇒ queue row dropped).

## Product entry points

```ts
import { defineTable, registerTables } from '@pkgs/db-schema';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite';

export const appSchema = registerTables([...TABLES]);
```

**Postgres** — the lock, the catalog read, the plan and the table DDL all run in
one transaction under `pg_advisory_xact_lock` (`reconcileLockSql`, the only lock
key). With `alreadyInTransaction: true` the caller's transaction and lock are
used. A later `indexPhase: 'only'` pass builds plain indexes with
`CREATE INDEX CONCURRENTLY` (it cannot run inside a transaction) and drops only
invalid leftovers of failed builds.

**SQLite** — `reconcileSqliteSchema` reads the catalog, plans and applies in one
transaction, and only reads the tables the schema declares. Undeclared tables
and columns, including tombstoned ones, are never touched.

**Infra packages** (sync-engine, kv, outbox, …) use the same `defineTable` API with
a package-local schema — never register those tables in product `appSchema`.
Never author `CREATE TABLE` strings; Biome grit `no-raw-create-table` bans them
outside `@pkgs/db-schema` emit.

## Tests and verification

Unit, contract and behaviour pins live in each package's `tests/`. The formal
model, the protocol model, conformance vectors, deterministic simulation, fault
sweeps, mutation checks and the assurance case are in
[`@pkgs/db-schema-root-harness-ts`](../db-schema-root-harness-ts/README.md).
