# Sync protocol model (TLA+)

`formal/tla/protocol.tla` models the protocol of [`FORMAL_MODEL.md`](FORMAL_MODEL.md)
and is checked with TLC from the pinned Apalache distribution
(`mise.toml`; `src/formal-tools.ts` runs it). `formal/tla/manifest.json` lists
every configuration, its expected outcome and the message TLC prints when it
fails; `tests/formal-tla.test.ts` requires each configuration to pass or fail
exactly as listed, on every pull request.

**This is bounded exhaustive model checking, not a proof.** TLC visits every
behaviour within the bounds below and nothing outside them. Unbounded claims
are the Lean theorems ([`FORMAL_LEAN.md`](FORMAL_LEAN.md)). No TLAPS proof
exists.

## What is modelled

- Clients with a durable queue of mutations in sequence order, a cache stamped
  with a checkpoint, a durable outcome per mutation, and an optional
  "not yet durable" window for a rejection (`AckBeforeDurable` mutant only).
- One server with a durable verdict per mutation, an effect counter, one data
  cell with tombstones, a monotone checkpoint and the set of accepted protocol
  versions. A mutation is a put, or a delete that is rejected unless the cell
  is live, so rejections occur legitimately.
- A network that is a set of messages: any message can be delivered any number
  of times, in any order, and arbitrarily late (processing a request or
  receiving a response does not remove it; merging consumes a snapshot);
  `DropMessage` loses one.
- Faults, each spending a shared budget `MaxFaults`: disconnect, credential
  expiry, revocation, deployment (accepted versions change, rollbacks
  included), another writer, client version change, message loss, restore of a
  device backup. Server restart in the middle of a non-atomic verdict is
  modelled for the mutant.
- Time is not a variable. A client away for any duration is a client whose
  steps are not taken while server-side steps and faults continue; fairness
  rules out starvation only where stated.

## Invariants and where they are checked

`TypeOK`, `NoSilentLoss`, `AtMostOnceEffect`, `NoResurrection`,
`NoPhantomConfirmation`, `UnknownOnlyAfterRestore` are state invariants.
`VerdictStability`, `DuplicateHarmless`, `PendingDurable`,
`NoStaleRegression`, `FailClosedVersion`, `AuthExpiryPreservesWork` and
`StorageFullRefusal` are action properties. `LiveResolved` (every saved
mutation eventually has a client-held outcome or was forgotten) and
`LiveConverged` are liveness properties under `Fairness`.

## Configurations

| Configuration | Bounds | Purpose |
| --- | --- | --- |
| `protocol-safety` | 1 client, 2 mutations, queue 2, batch 2, 2 versions, 1 fault of any kind (loss, disconnect, expiry, deploy, other writer, revoke) | Production behaviour (`keep`: dedup records never pruned) under every fault, one at a time |
| `protocol-safety-clients` | 2 clients, 1 mutation each, 1 fault (loss or another writer) | Interference between clients |
| `protocol-safety-watermark` | 1 client, 2 mutations, backup restore | The designed bounded-dedup protocol, including a device restored from backup |
| `protocol-liveness` | 1 client, 2 mutations, 1 fault; weak fairness on send, process, respond, receive, merge, reconnect, refresh, auto-upgrade | Progress |
| `protocol-liveness-mutant-nofairness` | same, no fairness | Must fail: shows the liveness result is not vacuous |
| `protocol-mutant-ttl`, `-expirywipes` | minimal | Pull request mutants: age-based dedup expiry re-applies a mutation; expiry clearing the queue loses work |
| `protocol-mutant-*`, `protocol-witness-*` (nightly) | minimal | The remaining mutants, each of which must violate its named property, and reachability witnesses (rejection, forgotten work, unknown outcome occur) so invariants are not satisfied vacuously |
| `protocol-nightly-*` | two faults, two mutations per client, three faults, watermark with message loss | Run by `formal-nightly` in the nightly coverage suite |

Mutants: age-based verdict expiry (`ttl`) and dropping verdicts without a
per-client sequence guard (`naivewatermark`) both re-apply a mutation
(`AtMostOnceEffect`); a client that drops the queue entry before durably
storing a rejection (`NoSilentLoss`); verdict and effect recorded in separate
steps (`AtMostOnceEffect`); merge without checkpoint comparison
(`NoStaleRegression`); accepting an unknown version (`FailClosedVersion`);
expiry clearing the queue (`AuthExpiryPreservesWork`); a stale snapshot
upserting over a tombstone (`NoResurrection`).

## Findings

1. Age- or count-based pruning of server dedup records is unsound for clients
   that can be offline for unbounded time (`ttl`). Dropping records a client
   has acknowledged is also unsound without a per-client sequence guard,
   because a delayed duplicate request re-applies (`naivewatermark`). The
   `watermark` protocol (per-client acknowledged sequence; requests at or below
   it answered `stale` with no effect) passes. Production does none of this and
   never prunes, so its dedup table grows without bound.
2. With the watermark protocol, a device restored from an old backup produces
   an explicit `unknown` outcome rather than a second effect or silent loss.
3. Revocation discards queued work; it is the specified product exit and is
   modelled as `forgotten`.

## Limitations

- Two clients with version changes, deploys and revocation together, and liveness for two clients, were tried and did not finish within the nightly limits (25 minutes, 3 GB); they are not claimed. Interference between clients is checked with loss and another writer only.

- One data cell and at most two clients, two mutations each: interactions
  between rows, query scopes and authorization are not modelled.
- Mutation bodies are one deterministic put or delete; SQL and savepoint
  grouping are not modelled.
- Liveness is for one client and one fault; TLC checks it on the finite graph
  and fairness is weak fairness on the listed actions. Eventual delivery of
  some request and response, valid credentials and an accepted version are
  assumptions, stated by the fairness conditions and the `AutoUpgrade` action.
- `TrackAct` adds a bookkeeping variable used by the action properties; the
  `act` variable is excluded from state fingerprints (`VIEW`).
- Symmetry reduction is used over clients.
