# Lean proofs of the sync engine model

Machine-checked proofs (Lean 4.36.0, core only, no Mathlib, no dependencies) about
the abstract machine in [`FORMAL_MODEL.md`](FORMAL_MODEL.md). Sources:
`formal/lean/syncproofs/*.lean`. Theorem inventory:
`formal/lean/manifest.json` (46 headline theorems, SYNC-01 to SYNC-14).

## Running and checking

From `formal/lean` (Lean from `mise` or elan, toolchain pinned in `lean-toolchain`):

```text
lake build                                  # ~7 s from clean
lake env lean syncproofs/axioms.lean        # prints one axiom line per headline theorem
```

A run is accepted when `lake build` succeeds and every line of the second command is
either `does not depend on any axioms` or `depends on axioms:` with a subset of
`propext`, `Classical.choice`, `Quot.sound`. Any `sorryAx` or other axiom fails. The
sources contain no `sorry`, `admit`, `axiom`, `native_decide`, `unsafe`, `partial` or
`implemented_by` (grep-checkable). `manifest.json` names every theorem the assurance
case may cite; each name must be printed by `axioms.lean`. `axioms.lean` is not part of
the `syncproofs` library root so ordinary builds stay quiet.

## What is modelled

| Module | Content |
| --- | --- |
| `model` | rows (live or tombstone), databases as total maps, mutations as deterministic `DB -> Option DB` with a write footprint, `replay` (refused mutations skipped), snapshot upsert (verbatim, no absence deletion), authorised projection |
| `server` | durable verdict map (dedup), effect counters, `process1`, batch processing in order, protocol gate `handle` |
| `client` | cache with checkpoint, durable queue, held verdicts, `mergeSnap` (drop unless strictly newer), `view = replay queue cache` |
| `system` | whole system: many clients, a message set that is never consumed (so duplication and reordering are free; `drop` models loss), 19 actions (save, refused save, send, handle, snapshot, merge, receive verdict, receive upgrade-required, drop, crash, restart, auth expire/refresh/revoke/sign-in, client upgrade, deploy, server write, authorisation change), `Run` over arbitrary action lists |
| `invariants` | the invariant bundle, its preservation by every action, and the headline theorems |
| `compaction` | the designed bounded-dedup protocol (watermark compaction) as its own machine, and the unsafe-pruning counterexample |

There is no time variable anywhere. A client absent for six months is a run with many
server actions and no client action between its disconnect and reconnect; every
theorem quantifies over all runs, so the duration is unbounded by construction.

## Theorems and their exact claims

| Id | Theorems | Claims | Does not claim |
| --- | --- | --- | --- |
| SYNC-01 | `no_silent_loss`, `client_belief_sound`, `inv_run` | in every reachable state each saved mutation is queued, or its verdict is durably held, or it is in `forgotten` (revocation); held verdicts always equal the server's recorded verdict; all invariants hold after any finite run | durability of the storage under the engine; that revocation is desirable |
| SYNC-02 | `at_most_once_effect` | effect count is at most one for every mutation id, under arbitrary duplication, reordering, loss, redelivery, restarts and deployments | exactly-once delivery; unique ids (assumed) |
| SYNC-03 | `verdict_stable_over_run`, `processBatch_stable` | a recorded verdict never changes or disappears in the uncompacted machine | anything about pruning (see SYNC-13) |
| SYNC-04 | `processBatch_idempotent`, `handle_idempotent`, `redelivery_harmless` | a batch or request processed twice equals once; a request redelivered after any intervening run leaves database and effects unchanged | that the second reply equals the first when other state changed (replies are the stored verdicts) |
| SYNC-05 | `step_queue_removal`, `run_keeps_queue`, `crash_durable`, `save_queues`, `refused_save_unchanged` | a queue entry leaves only with its verdict held in the same step, or by revocation; any run with no receipt or revocation for that client keeps every entry; a crash changes nothing durable | durability of the local database engine |
| SYNC-06 | `merge_stale_identity`, `merge_duplicate`, `merge_reordered`, `step_client_ckpt`, `step_srv_ckpt_mono` | a snapshot not strictly newer is a no-op; duplicates and older-after-newer are harmless; checkpoints never decrease except by explicit cache wipe | that checkpoints are comparable across scopes |
| SYNC-07 | `merge_view`, `full_resync_equals_incremental`, `wipe_resync_preserves_pending`, `view_history_independent` | view is the queue replayed over the merged snapshot; full resync equals incremental merge when the prior cache holds nothing outside the snapshot's scope; a cache wipe keeps the queue | equality without the scope hypothesis (see Findings) |
| SYNC-08 | `refused_isolation`, `process1_rejected_db` | replaying with a refused mutation equals omitting it; a server rejection leaves the database untouched | savepoint grouping and the 128-statement redo (abstracted away) |
| SYNC-09 | `no_resurrection`, `tombstone_verbatim`, `upsert_absent` | a tombstone becomes live only through a strictly newer snapshot that carries the live row; tombstones merge verbatim; absence is not deletion | that the server never un-deletes a row (domain mutations can) |
| SYNC-10 | `handle_unaccepted`, `unaccepted_version_noop`, `client_upgrade_keeps_work` | an unaccepted version changes no server or client state and is answered upgrade-required; upgrading wipes only the cache | the compatibility window itself (a deploy may set any acceptance function) |
| SYNC-11 | `auth_expiry_preserves_work`, `recv_requires_valid`, `save_without_credentials` | expiry changes no queue, verdict or cache; saves need no credentials | token refresh behaviour |
| SYNC-12 | `progress_head` | existence of a run that resolves the head mutation from any state with valid credentials, running session and accepted version (non-vacuity, no dead end) | liveness: that fair delivery makes it happen. That is the TLA+ model's job |
| SYNC-13 | `compaction_at_most_once`, `compaction_no_silent_loss`, `stale_never_hits_queue`, `watermark_below_queue`, `below_watermark_no_effect`, `unconditional_pruning_double_effect` | with watermark compaction at most once and no silent loss still hold over arbitrary runs including old duplicate requests; the stale answer never reaches a queued mutation; a request below the watermark has no effect whatever the client sends; unconditional pruning has a reachable double effect | that production implements compaction (it does not) |
| SYNC-14 | `project_authorised`, `snapshot_authorised`, `authz_change_keeps_delivered`, `upsert_no_invention`, `view_no_invention` | snapshots contain only rows authorised when produced; merging invents no rows; outside the queue's write footprint the view equals the cache; revoking authorisation does not erase delivered rows | that delivered data can be recalled |

The compaction machine requires a fresh id and a strictly increasing per-client
sequence number on save. The client advances an `acked` watermark only when no queued
mutation has a smaller sequence number, reports it, and the server raises its
watermark to the maximum reported. The server compacts verdict records strictly below
its watermark and answers any request below it `stale` before consulting records.

## Findings

1. **Merge equivalence needs a scope hypothesis.** Merging snapshot S into an arbitrary
   prior cache is not equal to merging into an empty cache: rows absent from S stay (no
   absence-as-delete, by design), and mutation replay can read any row. The proved
   statement requires the prior cache to hold nothing outside S's domain.
2. **Pruning verdicts by age or count is unsafe.** `unconditional_pruning_double_effect`
   is a concrete trace (save, send, handle, forget verdict, redeliver) with effect count
   2. Production avoids it today by never deleting `sync_engine_mutations_applied`;
   `pruneMutationArtifacts` only soft-deletes acknowledged rejections, whose rows stay
   joinable. The price is unbounded server growth; the compaction machine is the safe
   replacement.
3. **A watermark protocol turns a stale-backup restore into an explicit unknown.** Because
   the server checks the watermark before its records, a device restored from an old
   backup that resends resolved mutations gets `stale`, never a second effect.
4. **Compaction requires sequence numbers that survive local wipes.** The model keeps
   `nextSeq` and `acked` across revocation. Production deletes the local database on
   revocation and would restart `seq`; with the same client id those mutations would fall
   below the server watermark and be answered `stale` (explicit, never silent, but the
   work would be reported unknown). A client identity epoch is needed before compaction
   is built.
5. **Revocation discards pending work by product specification** (`specs/sync-engine`,
   "forgets writing that never reached anyone else"). The model keeps this as the only
   exit besides a verdict, as the explicit `forgotten` set. It conflicts with the
   requirement that pending work never be destroyed; resolving it needs a spec change.

## Abstraction gaps

- SQL, savepoints, batching limits, transport and the local storage engine are not
  modelled. Mutations are arbitrary deterministic functions; determinism of production
  mutation bodies, and that none decide conflicts by comparing client clocks
  (`env.now` is the client's `createdAt`), is an assumption.
- Mutation ids are assumed unique (uuid). A collision between two different mutations
  would make the server treat the second as a duplicate; the main machine does not
  require freshness, the compaction machine does.
- Per-client FIFO application on the server is not proved. The client only sends queue
  prefixes, so it holds by construction, but no theorem states it.
- Authorisation is a per-client row predicate fixed at snapshot time; query parameters,
  scopes and subscription membership are not modelled.
- Row versions and the checkpoint comparison are abstracted to natural numbers; wall
  clocks, backoff and retry timing do not exist in the model.
- The code in `src/` is related to the model only by the conformance checks in the
  harness, not by a machine-checked refinement.
