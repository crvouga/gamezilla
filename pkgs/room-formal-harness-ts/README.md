# `@pkgs/room-formal-harness-ts`

Formal specification, adversarial simulation and conformance evidence for the
room family: [`room-root-shared-ts`](../room-root-shared-ts/README.md),
`-server-ts`, `-client-ts`, the `room-adapter-*` packages and the example game
in [`room-root-harness-ts`](../room-root-harness-ts/README.md). Nothing here
ships. The room's behaviour is specified by [`specs/room/`](../../specs/room/);
this package states what the machinery under those behaviours guarantees, how
that is checked, and what is not.

Every claim below carries a class. **Proved** means a Lean theorem about the
model. **Model-checked** means TLC explored a bounded model exhaustively.
**Runtime-enforced** means production code refuses it and a test shows the
refusal. **Tested** means evidence short of those. **Assumed** means the room
depends on something outside it. **Unverified** is a gap. The machine-readable
mapping from each invariant to its evidence is
[`formal/assurance-case.json`](formal/assurance-case.json);
`tests/assurance-case.test.ts` fails when a cited theorem, property, test or
symbol does not exist, or a claim is stronger than its strongest evidence.

## Authority model

The room kernel is one serial chain per topic that turns commands into an
ordered log. State is a fold of that log. Who may extend the log is decided by
the server, never by a participant.

| | Match | Space |
| --- | --- | --- |
| Who decides | The room server, alone. | The room server, and only while the host's authority connection is present. |
| What a client sends | A command: an intention with an id. Never state, a result, a time or an identity. | The same. |
| What validates it | `authorize`, then the module's `handle` against the committed state, then one atomic commit. | The same, plus the connection view: a dependent connection cannot write while no authority connection exists. |
| Where the time comes from | The server clock. A client timestamp is read and discarded. | The same. |
| Who authored an entry | The connection's registered actor. A frame cannot name another. | The same. |
| Offline | A match has no offline authority: nothing commits without the server. | The host's device queues commands (bounded, durable) and applies them to its own display; the server commits or refuses them after reconnection, under the same rules. Other participants cannot write while the host is away and may read history if the module allows (`dependent-read`). |

A space's host is not trusted for competitive purposes. Host authority is
*sequencing and presence*, not a licence to write state: a host command still
passes `authorize` and `handle`, and a match runs in a room of its own, so an
offline or hostile host has no path into a match's log. One exception stands
outside the room and is **unverified**: local solo simulation, where a creator's
device relays its own simulation (`simulation-local-relay.ts`). Its results are
client-asserted by construction and must never feed competitive standing.

## What is proved, model-checked, enforced and tested

| Class | Where | What it establishes |
| --- | --- | --- |
| Proved | [`formal/lean`](formal/lean), Lean 4.36, core library only, no `sorry`, standard axioms only; [`manifest.json`](formal/lean/manifest.json) lists every theorem | The kernel over **any** game: the log is contiguous and the state is a function of it; a repeated command id changes nothing and returns the first outcome; a refused command leaves no trace; a command that already has an outcome replays it to a dependent connection even while the authority is away; only a writable connection extends the log, and only as its registered, unreserved actor and at server time; frames cannot carry another identity; reserved identities cannot register; acknowledged work survives a restart; projection withholds what a viewer may not read and is noninterfering; lossy, duplicated and reordered frames cannot corrupt a client's log; sync converges; a game's own invariant lifts to every reachable room. Four negative theorems show what breaks without the id-class guard. |
| Model-checked | [`formal/tla`](formal/tla), TLC from the pinned Apalache jar; [`manifest.json`](formal/tla/manifest.json) lists every configuration, bound and mutant | Clients, a host, a dependent, one or two rooms, message loss, duplication and delay, server crashes including a crash after a durable commit and before its reply, disconnects, hostile ids and forged identities, a client on another protocol version. Safety properties and liveness under weak fairness. This model found a real defect (a dependent connection resending a committed command while the host was away was told it was refused); the fix and its regression test are listed under [defects found](#defects-found-and-fixed). Every mutant (unguarded system commit, forged identity, no dedup, acknowledge before durable, views not enforced, cross-room routing, no version gate, no fairness) must violate exactly the property it names. |
| Runtime-enforced | `wire.ts`, `service-identity.ts`, `room-server*.ts`, the Durable Object and Bun hosts | Client ids are 1 to 128 characters of letters, digits, hyphen and underscore, and everything the room mints contains a colon, so the two cannot collide. A connection cannot register as the room's own scheduler, presence or service actor; the service grant is stripped from every connection; `handleClientMessage` refuses an identity other than its connection's; sync reads one page; frames over 1 MiB close the socket before parsing; a storage commit over a stored refusal fails. |
| Tested | `tests/adversarial-dst.test.ts` | Production `RoomServer` over fault-injecting storage under thousands of generated schedules of honest, replayed, hostile and forged commands, connects, disconnects, crashes, lost replies, clock jumps and availability changes. Eight invariants run after every step. A failure prints the seed and a shrunk counterexample. |
| Tested | `tests/storage-conformance.test.ts` | One contract suite, run against every storage adapter; cases that need durability, fault injection or several rooms run only where the adapter declares that capability. |
| Tested | `tests/mutation.test.ts` | Ten source mutants, each removing one check, must make a named test fail for a named reason. |
| Tested | `tests/resource-budgets.test.ts` | Operation counts on the hot path that must not grow. See [budgets](#performance-and-resource-budgets). |
| Tested | `tests/persisted-state-compatibility.test.ts` | A log written by an earlier release hydrates to the same state hash, so a reducer change that would silently reinterpret persisted rooms fails here. |

## Threat model

| Threat | Control | Class |
| --- | --- | --- |
| Illegal game action; turn-order manipulation | The module's `handle` on every command, serialized, against committed state. The framework cannot prove a game's rules; it proves it always asks them. | Game obligation |
| Unauthorized state change | No frame carries state. Only `command`, `signal`, `sync` and `ping` parse; everything else is ignored. | Proved, tested |
| Impersonation, authority escalation | Actor taken from the registration; reserved identities and the service grant cannot be claimed over the wire. Authenticating the registration belongs to the gateway. | Proved, runtime-enforced; gateway assumed |
| Replay, duplicate submission | Exactly-once per command id, durable across restart. | Proved, model-checked |
| Message reordering | One serial chain per room; the client resends its queue in order; stale commands are the game's to refuse. | Model-checked |
| Client clock manipulation | The server stamps time. | Proved |
| Fabricated results | A result is an event the module's `handle` produces from committed state. Local solo simulation is the exception above. | Game obligation; exception unverified |
| Unauthorized access, unauthorized subscription | Connection views: a presence connection never receives history; a denied or expired connection receives no signals. Admission is the gateway's. | Tested; gateway assumed |
| Hidden information | `audience` projection on welcome, commit and replay frames and on published signals. Sequence, actor and time of a withheld event stay visible. | Proved for event content |
| Cross-room, cross-user leakage | One server per topic; the Durable Object asserts its topic; a misrouted frame is refused. | Model-checked; routing assumed |
| Disconnect and reconnect abuse | Session takeover per `(identity, clientId)`; dedup; availability fences shared clocks. | Tested |
| Stale protocol | A frame of another wire version is ignored. There is no negotiation: a second version needs an explicit compatibility design. | Model-checked, tested |
| Input flooding | Roster cap (64), welcome page cap (512 entries, one bounded read), frame cap (1 MiB), client queue cap (256). **No per-connection rate limit exists** and every refused command stores a verdict: storage growth under a hostile authorised participant is bounded only by transport. | Mitigated; gap |
| Collusion, external assistance, automated play | Cannot be prevented by protocol. Not addressed. | Out of scope |

## Defects found and fixed

Each is registered in `libs/tools-harness-ts/goal/known-bugs/` and has a test
carrying a `// regression:` marker.

| Defect | Found by |
| --- | --- |
| A client could send a command id the room mints for itself (availability, presence, service) and poison the verdict table | Threat review, Lean negative theorems |
| A connection could register as the scheduler, presence or service identity | Threat review |
| The gateway-supplied service grant reached every connection | Threat review |
| A frame's identity was not bound to its connection in `handleClientMessage` | Lean authority theorems |
| A sync request loaded the whole log | Resource budget test |
| Scheduler ids shared the client id space | Id class proof |
| Frames of any size were parsed | Hostile-input tests |
| A storage commit over a stored refusal was a silent no-op | Storage conformance suite |
| A dependent connection resending a committed command while the host was away was told it was refused | TLC (`finding-refusal-contradicts-commit`) |

## Bounds and assumptions

* Lean models any game abstractly: its `handle`, `reduce`, `audience` and
  `authorize` are uninterpreted, so the theorems hold for all games and say
  nothing about any one game's rules. The lifting theorems (`reachable_game_safe`)
  make a game's own proof obligation explicit.
* TLC bounds are in each configuration and in `formal/tla/manifest.json`
  (`bounds`, `notEstablished`). Safety holds within them; a bounded model
  proves nothing beyond them.
* Assumptions, each cited by an assurance-case invariant: the gateway
  authenticates and overwrites identity and grants (`A-GATEWAY`); command ids a
  client chooses are unguessable UUIDs and trusted services choose ids outside
  the client id space (`A-IDS`); a Durable Object transaction commits all or
  nothing, and a Durable Object serves one topic (`A-DO-ATOMIC`); hibernation
  restore, close delivery and output gates behave as documented
  (`A-DO-PLATFORM`); ids that trusted services choose lie outside the client id
  space (`A-TRUSTED-IDS`); the scheduler is weakly fair (`A-FAIRNESS`); the
  JavaScript runtime and Lean, TLC and the JVM are correct (trusted computing
  base).

## Known limits (not proved, not hidden)

* The TypeScript is related to the models by tests, not by a checked
  refinement. The correspondence table below is the contract the tests defend.
* No test runs against a real Cloudflare runtime. The Durable Object adapter is
  exercised through an in-memory key-value fake that implements the documented
  transaction, ordering and 128-key `put` semantics (`TransactionalKv`).
  Hibernation, alarms, eviction, deployment propagation and platform limits are
  `A-DO-ATOMIC` and `A-DO-PLATFORM`, unverified in situ. A nightly job on a real
  runtime is the missing evidence, and needs infrastructure this change does
  not add.
* Extended offline host operation is covered by the client queue, storage and
  convergence tests and the Lean client theorems, not by a weeks-long
  simulation, and not for schema upgrades of persisted client state or expired
  credentials.
* Hydration replays the whole log (`O(log)`, about 1.5 ms per 5000 events in
  process). There is no snapshot, so a very long log lengthens every wake and
  deploy-driven restart.
* No per-connection rate limit, as above. Adding one needs a design for a
  client whose offline queue legitimately flushes hundreds of commands at once,
  and for the fact that the client drops a command the server refuses.
* Real-time execution (signals, runtime, checkpoints) has contract tests but no
  formal model. Lag compensation and prediction fairness are game-defined.
* Metadata confidentiality: who acted on a withheld event, and when, is visible.
* Latency percentiles below are in-process, on a shared loaded machine; they
  exclude network and storage latency.

## Performance and resource budgets

Budgets here are **operation counts**, because they are deterministic and fail
on a real regression; wall-clock budgets on shared CI hardware would be noise.

| Path | Budget | Test |
| --- | --- | --- |
| Accepted command | 1 verdict read, 1 commit, 0 tip reads, 0 log reads | `resource-budgets` |
| Refused command | 1 verdict read, 1 verdict write, 0 commits | `resource-budgets` |
| Commit fan-out | one frame object shared by every reader | `resource-budgets` |
| Sync request | one bounded read of at most 512 entries | `resource-budgets` |
| Audience checks per private commit | at most 3 per reader plus 3 | `resource-budgets` |

`bun run bench` prints in-process percentiles (accepted command with eight
readers, a welcome page, hydration of a 5000-event log). One run on a loaded
shared machine gave p50 4 us, p95 8 us, p99 17 us per command; p50 41 us per
welcome page; and a hydrate p50 of 1.5 ms. They are indicative, not budgets.
Real-time tick jitter, state propagation latency, memory per room and
participant, bandwidth, reconnection throughput and cost are **not measured**
here; the existing `@pkgs/room-root-harness-ts#bench` covers client hot paths.

## Correspondence

| Lean / TLA+ | Production |
| --- | --- |
| client frame | `routeRoomMessage` then `processRoomCommand` |
| injected, service and presence commands | `processInjectedCommand` |
| availability mint | `planAvailabilityCommit` |
| `storageCommit` (atomic log, outcome and tip) | `RoomStorage.commitCommand` |
| refusal record | `RoomStorage.putDedupOutcome` |
| restart | `RoomServer.hydrateFromStorage` |
| projection | `entriesFor`, `sendCommitted`, `sendDedupReplay` |
| view and authority | `connectionRefusal`, `participates`, `readsHistory`; `processRoomCommand` consults the verdict table before the view (`DecidedFirst`) |
| id classes | `isClientCommandId`, `parseClientToServerWire` |
| reserved identity | `isReservedRoomIdentity` in `registerConnection` and both hosts |

## Running it

Lean and TLC are pinned in the root `mise.toml`; this directory's `mise.toml`
selects them. From this directory:

```sh
mise install --yes http:lean http:apalache java
bun test tests
bun run bench
bun scripts/formal-nightly.ts
bun scripts/regenerate-golden.ts
```

CI installs the pinned tools only when this package's `test` or `formal-nightly`
task runs (`libs/tools-harness-ts/scripts/task-toolchains.ts`). Verify Nightly
runs `formal-nightly` in its `coverage` group (larger TLC bounds: two faults,
liveness with loss, duplication and disconnect, a hostile frame with a crash;
about six minutes) and `bench` in its `performance` group. A missing toolchain
fails the suite; nothing is skipped.

## Adding capability

* **A theorem or property.** Add it to the Lean sources and `axioms.lean` and
  `manifest.json`, or to `room.tla`, a configuration and the TLA manifest, then
  cite it from `assurance-case.json`. The assurance test fails until each
  exists.
* **A storage adapter.** Add it to `tests/storage-conformance.test.ts` with its
  capabilities. A capability it cannot meet is declared, not skipped.
* **A change to a reducer.** `persisted-state-compatibility` fails until the
  golden log is regenerated, which is the moment to decide whether rooms
  already persisted still mean what they did.
* **A new removable check.** Add a mutant to `tests/mutation.test.ts` naming the
  test that must catch it.
