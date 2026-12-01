# Sync engine formal model

The abstract machine that the Lean proofs (`formal/lean`), the TLA+ protocol
model (`formal/tla`) and the production conformance checks
(`src/abstract-state.ts`) all describe. Every claim of correctness for the
sync-engine package family is a claim about this machine; the assurance case
(`assurance/assurance-case.json`) records how strongly each is established.

## What the engine is (and is not)

Server-authoritative, snapshot-based replication with a durable client
mutation queue. There are no cursors, change logs or deltas on the wire: a
query answers with a full snapshot (tombstones included) and a checkpoint.
The client upserts every row verbatim and replays its pending mutations on
top. Consequently:

- elapsed time is not a state variable: a client that has been away for six
  months holds exactly the state of one that has been away for a second, plus
  more intervening server steps;
- no cursor can expire and no incremental history can be compacted away;
- row-image fanout over pubsub is a lossy optimisation and carries no
  correctness obligation.

Not provided: causal consistency across clients, multi-device domain locks,
exactly-once network delivery, and any ordering of mutations by wall-clock
time. Conflicts are resolved by serialized arrival at the server's
transaction; a mutation whose domain precondition no longer holds is
rejected with a durable verdict.

## State

Server:

| Name | Meaning |
| --- | --- |
| `db` | authoritative rows, tombstones are rows |
| `verdict : MutationId -> {applied, rejected}` | durable dedup and verdict record (`sync_engine_mutations_applied` + `sync_engine_write_rejections`) |
| `effects : MutationId -> Nat` | ghost: how many times a mutation changed `db` |
| `accepts` | protocol versions the deployed server accepts |
| `checkpoint` | monotone version stamped on every snapshot |

Client `c`:

| Name | Meaning |
| --- | --- |
| `cache` | last merged snapshot rows (stamped with its checkpoint) |
| `queue : List Mutation` | durable pending mutations in `seq` order |
| `rejections` | durable verdicts of rejected mutations, until acknowledged |
| `saved` | ghost: every mutation the client acknowledged as locally saved |
| `forgotten` | ghost: mutations discarded by an explicit, specified exit (revocation) |
| `version` | protocol/app version of the running client |
| `auth` | `valid`, `expired`, `revoked` |
| `view` | derived: `replay(queue, cache)`; never stored independently |

Network: a multiset of in-flight requests and responses. It may lose,
duplicate, reorder and delay any message without bound.

## Transitions

| Action | Atomic effect |
| --- | --- |
| `LocalSave(c, m)` | append `m` to `queue` durably, or refuse with `STORAGE_FULL` leaving everything unchanged; only an accepted save enters `saved` |
| `Send(c)` | emit a request carrying a prefix of `queue`; no state change |
| `ServerProcess(req)` | if the protocol version is not accepted: respond `upgrade_required`, change nothing. Otherwise in one transaction, for each mutation in `seq` order: if `verdict[m]` exists return it unchanged; else run `m` against `db`, record `applied` and its effect, or record `rejected` with no effect |
| `ClientRecv(resp)` | if auth is not `valid` the response is unusable; otherwise in one local transaction store the rejection (if rejected) and drop the mutation from `queue` |
| `Snapshot` | server answers a query with `(checkpoint, db projection)`; `ClientMerge` drops it when its checkpoint is not newer than the stored one, else upserts rows verbatim and re-derives `view` |
| `ClientCrash` / `ServerRestart` | volatile state is lost; `queue`, `rejections`, `cache`, `verdict`, `db` persist |
| `AuthExpire` / `AuthRefresh` | toggles `valid`/`expired`; never touches `queue` |
| `AuthRevoke` | specified product exit: `queue` and `cache` are discarded and every pending mutation joins `forgotten` |
| `Deploy` | changes `accepts` (old and new servers may both answer) |
| `ClientUpgrade` | changes `version`, wipes `cache`, keeps `queue`; `view` is re-derived |
| `OtherWrite` | arbitrary other mutations are applied to `db` and `checkpoint` advances |
| Network faults | drop, duplicate, reorder any message |

## Invariants

| Id | Statement |
| --- | --- |
| `SYNC-01 no-silent-loss` | every `m` in `saved` is in `queue`, has a durable client-held verdict, is awaiting acknowledgement of a recorded server verdict, or is in `forgotten` |
| `SYNC-02 at-most-once-effect` | `effects[m] <= 1` for every `m` |
| `SYNC-03 verdict-stability` | a recorded verdict never changes; a rejected mutation never applies and an applied one never rejects |
| `SYNC-04 duplicate-harmless` | re-processing a recorded mutation returns its verdict and leaves `db` unchanged |
| `SYNC-05 pending-durable` | crash, restart, upgrade, auth expiry, offline periods of any length and refused saves never remove a queue entry; only `ClientRecv` of a verdict and `AuthRevoke` do |
| `SYNC-06 no-stale-regression` | a snapshot whose checkpoint is not newer than the stored one never changes `cache`; stored checkpoints are monotone |
| `SYNC-07 view-derivation` | `view = replay(queue, cache)` for every reachable state, so a full resync and an incremental merge of the same snapshot produce the same view |
| `SYNC-08 rejection-isolation` | a rejected mutation changes neither `db` nor the replay outcome of any other pending mutation |
| `SYNC-09 no-resurrection` | a stale or replayed snapshot cannot turn a tombstone back into a live row; only a newer authoritative write can |
| `SYNC-10 fail-closed-version` | an unaccepted protocol version produces `upgrade_required` and changes nothing server-side; the client's queue survives |
| `SYNC-11 auth-expiry-preserves-work` | expiry never changes `queue` or `rejections` |
| `SYNC-12 convergence` | under fair delivery, valid credentials and an accepted version, every saved mutation reaches a client-held verdict and the client view equals `replay(queue, db)` |
| `SYNC-13 bounded-dedup` | design target: verdicts below a client-acknowledged watermark may be discarded; discarding by age is unsafe. Not implemented in production |
| `SYNC-14 authorization-boundary` | a snapshot contains only rows authorised at the time it is produced; revoking access stops future delivery and does not erase rows already delivered |
| `SYNC-15 clock-skew-tolerance` | a client clock that is skewed, reset or hostile never loses or duplicates work and never decides conflict outcomes. Known gap: by default the server picks the moderation rule set from the client-asserted creation time (`contentRulesTime: 'created'`) |

## Assumptions (outside the engine's guarantees)

- The local database durably persists a committed transaction (browser
  storage may be evicted; a device can be lost or restored from a stale
  backup, which would resubmit a mutation whose dedup record may have been
  discarded by SYNC-13 compaction).
- The server database commits atomically and durably.
- Mutation definitions are deterministic functions of `(db, args, env)` where
  `env.now` is the client-recorded creation time; no conflict decision may
  depend on comparing client clocks.
- Liveness needs eventual delivery of some request and response, valid
  credentials and an accepted protocol version.
