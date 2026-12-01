# `@pkgs/db-schema-root-harness-ts`

Formal verification, deterministic simulation and conformance evidence for the
`db-schema-*` family: [`@pkgs/db-schema-root-shared-ts`](../db-schema-root-shared-ts/README.md),
`-postgres-shared-ts`, `-postgres-server-ts`, `-sqlite-shared-ts` and
`-sqlite-harness-ts`. Nothing here ships; it exists so that unsafe reconciliation
is impossible within a stated, checked operating model.

## The safety contract

Reconciliation moves a database toward a declared schema through a closed set of
primitive operations. The contract, in the model's terms
([`formal/lean/dbschema/model.lean`](formal/lean/dbschema/model.lean)):

| Invariant | Meaning |
| --- | --- |
| Backward compatibility | An *application* is the set of `(column, type)` pairs it reads and writes. After any accepted plan, every application supported before is still supported: its columns exist with the same type, and every column it does not know is nullable, so its inserts stay valid. |
| Data preservation | No cell, row or table disappears or changes. Backfill writes only `NULL` cells of a column added by the same plan. |
| Atomicity | A plan runs in one transaction and is all-or-nothing; the catalog read, the plan and the DDL share that transaction and one advisory lock. |
| Idempotency | A database that satisfies the declaration yields the empty plan. |
| Determinism | The plan is a pure function of declaration and catalog; table order permutes whole blocks only. |
| No downgrade | An older build never alters what a newer schema established and never drops an index. |
| Fail closed | Unknown columns, type changes, wrong tombstone types, a nullable key and uniqueness on an existing table are refused before any statement exists. |

The machine-readable mapping from each invariant to its evidence, with an honest
classification, is [`formal/assurance-case.json`](formal/assurance-case.json).
`tests/assurance-case.test.ts` fails when a theorem, test, symbol or assumption
it cites does not exist, when a claim is stronger than its strongest evidence,
or when an operation kind has no entry.

## What is proved, model-checked, enforced and only tested

| Class | Where | What it establishes |
| --- | --- | --- |
| Machine-checked proof | [`formal/lean`](formal/lean) (Lean 4.36, core library only, no `sorry`, standard axioms only) | Every primitive operation refines the schema (`step_refines`); plans compose (`run_refines`, `run_supports`); data is preserved (`run_preserves_cells`); uniqueness exists only on tables a plan creates (`unique_indexes_only_on_new_tables`); the planner is a fixed point on a satisfied schema (`plan_idempotent`); fail-closed rejections; a database satisfying a newer schema supports every older one and no older plan can unsupport it (`satisfies_supports`, `older_never_downgrades`); evolution is transitive (`Evolves.trans`); table blocks permute (`planTables_swap`). |
| Bounded exhaustive model checking | [`formal/tla`](formal/tla) (TLC, bundled in the pinned Apalache jar) | Two reconcilers, versions 1 to 3, three columns, two rows, up to two crashes: atomic visibility, exclusion, no downgrade, apply-once under ambiguous commits, monotone data, deployed versions stay supported, offline queues stay syncable, and eventual convergence under weak fairness. About 100,000 distinct states. Three mutants (destructive repair, deploying before reconcile, unlocked reads) are checked: the first two must violate, the third must still be safe. |
| Differential refinement (tested) | `tests/conformance.test.ts`, `tests/executor-conformance.test.ts` | The Lean planner emits 160 vectors; the production planner must produce the same operations or the same refusal for the table, index and full selections, reach the same post-state in `simulatePlan`, and the production executor on the emulated engine must reach the same catalog. The committed vectors must equal what Lean emits now. |
| Runtime-enforced | `sealed-plan.ts`, `simulate-plan.ts`, `backfill-expression.ts`, `emit.ts` | A driver executes only a sealed plan; `sealPlan` replays every operation against a model of the catalog, refuses what is not applicable and refuses a plan whose result would not satisfy the declaration. |
| Tested | `tests/dst.test.ts`, `fault-sweep.test.ts`, `properties.test.ts`, `negative-space.test.ts`, `mutation.test.ts` | Deterministic simulation of the production reconcilers with injected failures at every statement boundary, lost connections, ambiguous commits, rollbacks and mixed versions on both engines; property tests over generated schemas and catalogs; the negative space; six source mutants that must each be killed. |
| External assumption / unverified | `assurance-case.json` | See below. |

## Bounds and assumptions

* Lean names are natural numbers below a bound `N`; any finite schema fits.
  Values are opaque tokens and backfill functions are uninterpreted
  (`A-ABSTRACTION`). The proofs hold for every `N`.
* The TLA+ bounds are in `formal/tla/mc.tla` and `safe.cfg`. Safety holds within
  them; a bounded model proves nothing beyond them.
* `A-TX-DDL`, `A-ADVISORY-LOCK`, `A-DRIVER-VALUES`, `A-DEPLOY-ORDER` and
  `A-PG-EMULATOR` are external assumptions listed with their reasoning in the
  assurance case.

## Known limits (not proved, not hidden)

* The universal theorem *"every plan the planner emits executes and establishes
  the declaration"* is **not** proved. What exists is the fixed-point proof
  (`plan_idempotent`), the runtime convergence check in `planServer` and
  `planClient`, and the vectors, in which the Lean planner's own plans run and
  satisfy the declaration.
* Postgres is exercised through the in-repo emulator; the repository offers no
  real PostgreSQL to tests. SQLite is the real engine through `bun:sqlite`.
* No test drives two real connections at once; concurrency is the TLA+ model plus
  `A-ADVISORY-LOCK`.
* There is no atomicity across a client database and a server database, and none
  is claimed. Each reconciles atomically; compatibility is monotone.
* Plain Postgres indexes are built outside the transaction. They carry no data
  and no semantics; a failed build is dropped and rebuilt.
* The TLA+ model is related to the production drivers by documented
  correspondence and by simulation, not by a checked refinement.
* Schema-changing SQL outside this family (automatic indexes, the KV table's
  storage knobs, a catalogue-load index drop) is listed in
  `tests/repository-guards.test.ts` as an approved exception and is **not**
  covered by these guarantees.

## Correspondence

| Lean | TLA+ | Production |
| --- | --- | --- |
| `Op` constructor | action over `cols` | `ServerOperation` kind (`create_unique_index` is `createTable` with `uniques`) |
| `step` guard | `StageOp`, `CommitConflict` | `simulatePlan` |
| `run` over a plan | `SendCommit` then `CommitOk` | one transaction in `postgres()` / `sqlite()` |
| `Supports` | `AllDeployedSupported`, `QueuedSyncable` | the evolution gate `diffSnapshots` |
| `planAll` | `PlanStep` | `planServer`, `planClient` |
| `Satisfies` | `Converges` | the residual-plan check in `planServer` |

## Running it

Lean and TLC are pinned, not installed globally. [`mise.toml`](mise.toml) in this
directory pins Lean; the root `mise.toml` pins Java and Apalache.

```sh
cd pkgs/db-schema-root-harness-ts
mise install http:lean java http:apalache
bun test tests
bun scripts/regenerate-vectors.ts
```

CI installs the pinned tools only when this package's `test` task is going to run
(`libs/tools-harness-ts/scripts/task-toolchains.ts`, called by `turbo-ci-run`), so a
pull request that does not reach it pays nothing. `LEAN_HOME`, `APALACHE_HOME` and
`JAVA_HOME` override discovery. A missing
toolchain fails the suite; nothing is skipped.

## Adding capability

* **A new operation.** It needs a constructor in `Op` and a `step` guard, a
  refinement case in `step_refines`, an entry in `assurance-case.json`
  (`operations`), a closed emitter case, a `simulatePlan` rule, vectors that use
  it, and a negative test. The assurance test fails until each exists.
* **A new engine.** It needs an entry in `ENGINE_CAPS` and must be added to
  `SIMULATED_ENGINES` with a deterministic-simulation world; the guard test
  compares both lists.
* **A new database file or SQL path.** Schema-changing SQL anywhere else is a
  failing test; the approved list may only shrink.
