# Sync engine assurance

What is established about the sync-engine package family, how strongly, and
what is not. The abstract machine is [`FORMAL_MODEL.md`](FORMAL_MODEL.md); the
machine-readable mapping from every invariant to its evidence is
[`assurance/assurance-case.json`](../assurance/assurance-case.json), checked by
`tests/assurance-case.test.ts` on every pull request.

No claim here is "the sync engine is proven correct". The Lean proofs and the
TLA+ checks are about the model; production code is tied to the model by
conformance checks and simulation, not by a refinement proof.

## Strength classes

| Class | Meaning here |
| --- | --- |
| `machine-checked-proof` | A Lean theorem about the model, built from at most `propext`, `Classical.choice`, `Quot.sound` (`tests/formal-lean.test.ts`). |
| `bounded-model-checking` | TLC exhausts every behaviour of the TLA+ model within the stated bounds ([`FORMAL_TLA.md`](FORMAL_TLA.md)). Not a proof for unbounded systems. |
| `runtime-enforced` | Production code rejects or prevents the violation. |
| `empirically-tested` | The production implementation, run under the deterministic simulator, never violated the invariant (`src/abstract-state.ts` reads the model's abstract state from the real databases after every step). |
| `external-assumption` | Relied on, not checked. |
| `unverified` | No evidence. |
| `machine-checked-refinement` | **Unavailable.** No proof relates the TypeScript to the model; the assurance case refuses to claim it. |

Removing a claimed class from an invariant's `floor`, or citing a theorem,
property, mutant or file that does not exist, fails the test.

## Consistency model

Server-authoritative serial replay. A client holds the last merged snapshot and
a durable queue; what it shows is the replay of the queue over the snapshot.
There are no cursors, deltas or change logs, so no cursor can expire and no
history can be compacted away from a returning client. Conflicts are decided by
the order mutations arrive at the server's transaction and by each mutation's
own preconditions; a mutation that no longer holds is rejected with a durable
verdict and a notice on the device. Nothing orders mutations by client clock.

## Long offline operation

A client returning after months holds the same state as one returning after a
second, plus more intervening server steps; the models have no time variable,
so every property is over arbitrary run lengths. Audit of the hidden time
assumptions:

| Assumption | Finding |
| --- | --- |
| Mutation dedup expiry | None. `sync_engine_mutations_applied` is never pruned, so a retry after any delay is answered from its stored verdict. The cost is growth without bound (SYNC-13). Age-based pruning is unsafe (Lean `unconditional_pruning_double_effect`, TLC `ttl` mutant); only a client-acknowledged watermark design is proved safe and it is **not implemented**. |
| Cursor expiry, change-log retention, compaction | Not applicable: snapshot protocol. |
| Tombstone collection | Not implemented; tombstones accumulate on the server and on devices. |
| Client queue cleanup | Acknowledged queue rows are tombstoned, never purged, so device storage grows with lifetime writes. A full device refuses further writes before saving them (`STORAGE_FULL`). |
| Protocol window | Exactly protocol 3. Anything else gets `upgrade_required`, changes nothing on the server and keeps the client's queue (SYNC-10). There is no compatibility window to verify. |
| Credential expiry | Expired or unrefreshable credentials keep every pending write (SYNC-11); pinned by `tests/long-offline.test.ts` and killed-mutant evidence. |
| Revocation | **Conflicts with the offline requirement.** Revocation deletes the identity database including unsent writes, by product spec (`specs/sync-engine/note-conflicts.feature`: "forgets writing that never reached anyone else"). The models keep it as the explicit `forgotten` exit. Changing it is a product decision and a `spec:` commit. |
| Schema evolution | Local schema epoch bumps wipe the cache but keep and replay the queue; covered by the crash-point sweep and the long-offline campaign. |
| Clock skew and resets | Skew never lost or duplicated work in simulation. By default the server picks the moderation rule set from the client-asserted creation time (SYNC-15), so a hostile clock can choose an older rule set. |
| Cached authorization | Mutations are authorised at replay time as the authenticated actor; authorization is not cached on the client. |
| Identifier reuse, storage eviction | Mutation ids are assumed unique. Eviction or restore of device storage is outside the guarantee; under the watermark design a restored backup would surface as an explicit unknown outcome. |
| Idle work | The periodic query refresh kept waking queries while the platform reported offline. Fixed (`sync-reconcile-tick-polls-while-offline`); the upload queue still re-reads its table every 100 ms while idle and online, which the simulator makes expensive and a battery pays for. |

## Findings, and what was done

| Finding | State |
| --- | --- |
| Periodic refresh polled while offline | Fixed and pinned. |
| Unreferenced raw-CRUD upload path (`upload-handler.ts`, `upload-batch.ts`) | Deleted. |
| Harness could not simulate a credential that cannot be refreshed | Added `refreshUnavailable`; the engine keeps the queue. |
| Lean: "merge into any cache equals merge into an empty cache" is false | Rows absent from a snapshot persist by design; SYNC-07 is proved with the cache inside the snapshot's scope. |
| Watermark compaction needs sequence numbers that survive a local wipe | Production restarts `seq` after a wipe; a client identity epoch is needed before compaction can ship. |
| Server dedup metadata and client tombstoned queue rows grow without bound | Documented; design proved; not implemented. |
| Revocation destroys unsent writes | Needs a product decision. |
| Moderation rules chosen by client-asserted time | Documented (SYNC-15); needs a per-device last-contact record to bound. |
| Upload queue 100 ms idle poll | Documented; making it purely event-driven needs every enqueue path proven to wake it. |

## Trusted base and unverified boundaries

- Lean's kernel and the three standard axioms; TLC.
- Mutation bodies are assumed deterministic; the models treat them as opaque
  total functions.
- SQL, savepoint grouping and SQLite/Postgres transaction semantics are not
  modelled. The simulator runs SQLite on both sides; `tests/constraint-batch-rollback.test.ts`
  exercises the server transaction against the Mockingbird Postgres simulator.
  Real Postgres, Hyperdrive, Durable Objects and browser storage engines are
  **not** exercised by anything here.
- Mixed-version rollout is covered only for the local schema variants the
  harness defines and the single protocol version; hundreds of concurrent
  server versions are not simulated.
- Reconciliation of `db-schema-*` at the server boundary is not covered.
- Performance and resource bounds are not formally established.

## Running

- `bun test` in this package runs the Lean proofs (`lake build`, then axiom
  report), every TLC configuration in `formal/tla/manifest.json`, the
  assurance-case consistency checks and the simulations.
- `bunx turbo run mutation-evidence --filter=@pkgs/sync-engine-harness-ts`
  applies each production mutant and requires its test to fail (a few
  minutes; not part of the pull request gate).
- `PBT_RANDOM=1 PBT_NUM_RUNS=150 bun test tests/long-offline.property.test.ts`
  explores fresh seeds.
