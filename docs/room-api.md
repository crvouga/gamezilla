# Room API proposal · draft 2

**Agreed boundary (Option C)** — Room provides generic typed multiplayer operations. Domain adapters own game-facing methods.

**Proposed room contract** — Keep one room per topic. Give it a typed state view, durable commands with individual receipts, and optional typed live channels. Put the simulation behind a game-session adapter. Choose the delivery guarantee per operation. A single space can host chess, switch to Pong and keep its roster, grants and history throughout.

The examples sketch the proposed TypeScript contract. Names are provisional. No runtime or protocol changes are included.

## Review round 2 · Room public API

The proposed API below is the focus of this round. Sections 1–5 give the original examples, measurements and migration rationale. Only the boundary between Room and game adapters is settled.

### Public entry points

| Audience | Proposed entry point | Surface |
| --- | --- | --- |
| Shared feature code | room-root-shared / contract | `defineRoom`, `command`, `channel`, message validators and inferred types |
| App and feature adapters | room-root-client / client | `createRooms`, `Rooms`, `Room`, `Readable`, `Receipt`, `Live` |
| Room authority authors | room-root-server / authority | `serve`, decision, access, effects and live runtime types |
| Server integration | room-root-server / host | `createRoomHost`, authenticated peer and trusted service interfaces |
| Platform and tests | Dedicated adapter and harness entry points | Storage, transport, scheduling, wire codecs, simulation of network faults and diagnostics |

Keep existing package boundaries. These are suggested subpaths. Solid bindings consume the client API. The shared contract imports neither UI nor server infrastructure. Existing wire names remain stable independently of TypeScript names.

### Client surface for review

```ts
const rooms = createRooms(ports)                  // once per app session
const room = await rooms.open(contract, id)       // local hydration
const cached = room.state.read()
const stop = room.state.watch(selectValue, render, { immediate: true })
await room.whenReady({ signal, timeoutMs: 5000 }) // optional sync barrier

const receipt = room.command(rename, { name: 'North' })
const outcome = await receipt.wait({ signal, timeoutMs: 5000 })

const cursor = room.live(cursors, { documentId })
const off = cursor.on(moved, draw)
const disposition = cursor.send(move, { x, y })
cursor.close()
await room.close()
```

`rename`, `cursors`, `moved` and `move` are example descriptors supplied by a feature. No feature names are built into Room. A descriptor is a stable definition created once, carrying a wire name, validation and delivery policy. It is distinct from a per-send payload.

```ts
interface Rooms {
  open<D extends Contract>(definition: D, id: string): Promise<Room<D>>
  close(): Promise<void>
}

interface RoomView<D extends Contract> {
  readonly state: Readable<ViewOf<D>>
  readonly confirmed: Readable<ViewOf<D>>
  readonly status: Readable<Status>
  readonly roster: Readable<readonly Actor[]>
  whenReady(options?: WaitOptions): Promise<void>
  close(): Promise<void>
}

interface Commands<D extends Contract> {
  command<C extends CommandOf<D>>(type: C, args: InputOf<C>): Receipt<ReplyOf<C>>
}

interface Channels<D extends Contract> {
  live<L extends ChannelOf<D>>(type: L, scope: ScopeOf<L>): Live<L>
}

type Room<D extends Contract> = RoomView<D>
  & ([CommandOf<D>] extends [never] ? {} : Commands<D>)
  & ([ChannelOf<D>] extends [never] ? {} : Channels<D>)

interface Live<L extends Channel> {
  readonly ready: Readable<boolean>
  send<M extends UpstreamOf<L>>(type: M, data: InputOf<M>): Disposition
  on<M extends DownstreamOf<L>>(type: M, receive: (data: OutputOf<M>) => void): Stop
  onError(listener: (error: LiveError) => void): Stop
  close(): void
}

type Status = {
  phase: 'connecting' | 'syncing' | 'ready' | 'offline' | 'closed'
  hasConfirmedState: boolean
  hasRoster: boolean
}
type WaitOptions = { signal?: AbortSignal, timeoutMs?: number }
type Disposition = 'accepted' | 'replaced' | 'offline' | 'stale' | 'forbidden' | 'busy'
type Stop = () => void
```

Type extraction helpers are illustrative. The contract controls which operations exist. Runtime permissions can narrow them further. A read-only contract has no command method. A viewer of a writable contract may still receive a refusal. Presence-only access must never hydrate a previously authorized board.

### Semantics callers can rely on

1. **Read.** State includes local predictions. Confirmed is the latest authorized durable view known to this client and may be stale offline. A cached initial value does not establish freshness. With no predictions the two reads share a reference. Status and roster updates preserve that reference. Install all changes from one batch before notifying any subscriber.
2. **Observe.** Watch returns an idempotent unsubscribe. Use selector plus listener for slices, or listener alone for the entire value. Default to changes only. Immediate invokes synchronously with the current selection. No whole-history replay. This is a current-value interface, so use a separate history reader for auditing every event.
3. **Connect.** A successful open provides local access. Ready means the current connection has completed admission and durable sync. It does not guarantee roster freshness, permanent connectivity or readiness of a live stream. A readiness wait rejects on timeout, abort or closure. Connection loss after readiness is visible through status.
4. **Command.** A receipt distinguishes durable decisions from uncertainty. Its ID is available synchronously. Timeout and abort affect only one wait. Use a second wait on the same receipt after reconnect. Never automatically issue a fresh command ID after an ambiguous result. Keep prediction and offline policy on the descriptor, outside call sites.
5. **Live.** Bind a typed scope once. Ready means eligible to send, independently of whether an initial feature snapshot has arrived. The channel may recover on reconnect to the same scope. Revoked or superseded scopes stay stale. Local admission is synchronous. Server errors are asynchronous. No implicit command fallback.
6. **Close.** A channel owns its subscriptions. A room lease owns its channels and waits. Closing an owner releases children, even if consumers forget the individual stop functions. Other leases remain active. New operations after closure fail locally. Persisted pending commands retain their IDs. Closing the app session clears in-memory identity-scoped resources.

### Server counterpart

```ts
const authority = serve(contract, {
  access, decide, audience, effects, presence, availability, live
})
const host = createRoomHost(serverPorts)
const server = await host.open(authority, id)
const peer = server.attach(authenticatedPeer)
await peer.receive(rawFrame)
peer.close()
await server.close()
```

The host is the only layer that sees raw frames. A feature decision receives validated input, current authoritative state and trusted actor, time and request ID. It returns a refusal or events with optional effects. Live handlers receive typed channel inputs and can publish scoped messages or submit durable system commands. Keep privileged service writes, identity erasure, storage and transport replacement off the ordinary room handle.

### Decision for this round

Prefer **descriptor arguments** such as `room.command(rename, args)` and `room.live(cursors, scope)` over **generated properties** such as `room.commands.rename(args)` and `room.channels.cursors(scope)`. Both can be type safe. Properties give better discovery from a room variable. Descriptors work directly with the existing message namespaces, support independently registered space features and avoid building a method tree for every room. This choice is about composition and discoverability. It does not imply a measured performance difference.

## 1. Start with the caller

### Chess in a space

Today [confirmGameSessionChoice](../libs/game-session-client-ts/src/confirm-game-session-choice.ts) coordinates two subscriptions, a timer, pending cleanup, local persistence and a search through history. This is the essence of its online path, abbreviated.

```ts
const inspect = () => {
  const fact = room.getLog()
    .map(entry => gameSessionChangeAnswer(entry.event))
    .findLast(answer => answer?.commandId === id)
  if (fact) settle(fact.reason)
}
const off = room.subscribe(inspect)
const results = room.subscribeCommandResult(result => {
  if (result.commandId === id && !result.ok) fail(result.error)
})
id = room.dispatch(ChangeGameSession(choice))
if (id === null) fail(RoomMetaAttr.lastError.from(room.getSnapshot()))
else inspect()
```

Proposed usage in the game-session layer, using a descriptor inferred from the existing message schema.

```ts
const room = await rooms.open(space, spaceId)
const stop = room.state.watch(selectBoard, renderBoard)

const move = room.command(changeGame, {
  operation: 'move', gameId, revision, ply, uci: 'e2e4'
})
const result = await move.wait({ timeoutMs: 15_000, signal })
switch (result.kind) {
  case 'committed': return showChoiceResult(result.reply)
  case 'refused':   return showError(result.error)
  case 'unknown':   return showPending(move.id)
}
```

A board should ordinarily call `session.move('e2e4')`. The session captures game ID, revision and ply from the displayed position. The server checks them, the turn and authoritative time. Using the room sequence for this check would reject valid moves after unrelated space activity.

**Why a reply matters.** A committed [game-session event](../libs/game-session-shared-ts/src/game-session-commands.ts) can carry a refusal reason. A successful append alone cannot tell the UI that the move succeeded. The descriptor decodes the matching visible events in this command's batch into `{ kind: 'played' } | { kind: 'declined', reason }` for moves. A missing required answer yields an explicit unknown outcome. Never infer success from an empty batch. Commands with no reply may explicitly declare void and commit zero events.

**Matched chess is different.** [Match rooms](../libs/game-matchmaking-shared-ts/src/match-room.ts) accept service updates from the [SQL outbox consumer](../libs/game-session-server-ts/src/multiplayer-room-server.ts). Expose `rooms.open(match, id)` as a read-only replica. Keep mutations on the existing match service. Only the service can send the projection update. Retain revision, terminal outcome and erasure guards. Giving the board a second write path would create two authorities.

### Pong in the same space

Today the [session client](../libs/game-session-client-ts/src/room-simulation-session.ts) selects local or remote execution, filters a shared stream, tracks steering and refreshes snapshots. The [profile](../libs/pong-harness-ts/src/pong-room-profile.ts) illustrates the transport integration.

```ts
room.subscribeSignal(message => {
  if (SimulationStateChanged.is(message)) remember(message.payload)
})
room.sendSignal(RequestSimulationSnapshot({ version: 1 }))
room.sendSignal(SubmitSimulationInput({
  version: 1, epoch, playerId, sequence, tick, value
}))
```

Proposed game integration and the lower-level API its adapter uses.

```ts
// Board
const play = session.simulation(pong)
play.control({ kind: 'target', target: 0.65 })
play.release()
play.dispose()

// Inside the simulation adapter
const live = room.live(simulation, { gameId, epoch })
const offFrame = live.on(snapshot, acceptSnapshot)
const offRelay = live.on(relayedInput, predictOpponent)
const offReady = live.ready.watch(ready => {
  if (ready) live.send(requestSnapshot, {})
}, { immediate: true })
const status = live.send(input, { playerId, sequence, tick, value })
live.close() // also removes its listeners
```

The session owns tick scheduling, neutral input, leases, prediction, interpolation and acknowledgments. Keep [defineSimulation](../libs/pong-shared-ts/src/pong-game.ts) and the local replica. Live binds scope and codecs once. A stale handle cannot send into a rematch. A spectator gets snapshot and relay subscriptions plus refresh permission, without control rights. Device takeover revokes the old handle and resets held input. Rebind on generation change. Existing standalone previews can use a small channel without a simulation.

## 2. Exact public boundary

| Today | Proposed | Reason |
| --- | --- | --- |
| Open with module, storage, transport, identity, clock, timers, ID factory and hooks | Configure `createRooms(ports)` once, then `rooms.open(contract, id)` | Keep platform details in app bootstrap and injectable in tests |
| `getSnapshot()` merges metadata into the domain object | `state`, `confirmed`, `status`, `roster` are separate readables | A reconnect should not rebuild the board. Optimism is explicit |
| Global subscription, Solid selectors, named registry | `read()`, `watch(selector, fn, options?)`, Solid bindings over the same readables | Stable snapshots, default Object.is comparison, unsubscribe returned |
| `dispatch()`, global results, sticky last error | `command(descriptor, args)` returns a receipt | Correlate concurrent work, including immediate loopback replies |
| `sendSignal(Message)`, `subscribeSignal` | Typed, directional channels with declared queue policy | Prevent accidentally persisting input or sending server frames |
| `getLog()`, queue IDs, flush, replace transport, live storage | Paged visible history and separate host, diagnostics and recovery interfaces | Keep replay tools available without exposing storage to game UI |
| Server constructor, hydrate, register, repeat identity per message | `await host.open(...)`, then `server.attach(authenticatedPeer)` | Make readiness and identity binding part of construction |

```ts
interface Readable<T> {
  read(): T
  watch(listener: (next: T) => void, options?: { immediate?: boolean }): Stop
  watch<U>(select: (value: T) => U, listener: (next: U) => void,
           options?: { immediate?: boolean, equal?: (a: U, b: U) => boolean }): Stop
}
interface Receipt<R> {
  readonly id: string
  wait(options?: { timeoutMs?: number, signal?: AbortSignal }): Promise<
    | { kind: 'committed', reply: R, throughSeq: number }
    | { kind: 'refused', source: 'local' | 'server', error: RoomError }
    | { kind: 'unknown', reason: 'timeout' | 'aborted' | 'closed'
        | 'invalidated' | 'missing-reply' }
  >
}
```

Expose `room.status.read().phase` as connecting, syncing, ready, offline or closed, alongside cache and roster freshness. Open returns after local hydration. `await room.whenReady({ signal })` waits for current admission and sync. Roster readiness is independent. Acquire a lease per open, share only within the same topic, contract, principal, device and access scope. Closing one lease releases its listeners and waits. Final close flushes local writes and disposes the transport. Surface write failures.

**Command contract**

- Register before optimistic processing or sending. Validate locally and report immediate failures through the same receipt. Predict only where defined. Keep authoritative effects separate from reversible local effects. Reuse the fast acknowledgment path and rebase pending predictions on divergence.
- Default new competitive commands to require sync at submission. Explicitly opt in to persisted offline queueing for eligible operations. Preserve current [waiting-move rules](../libs/game-session-shared-ts/src/game-session-waiting-move.ts) during migration. A local solo save has a distinct local result after persistence. It cannot claim server confirmation.
- After a possible send, retry the same ID on readmission. Timeouts and aborts stop waiting only. Repeated waits may observe a later verdict. Keep unsettled work bounded by the outbox. After reload, reattach to pending IDs. Historical lookup beyond retained outcomes needs a separate protocol decision.
- Resolve committed only after the visible batch is incorporated into confirmed state. On a sequence gap, hold the outcome until caught up. Use the correlated batch even when a welcome already applied its events. Ignore duplicates and unrelated IDs. For zero events use the local confirmed cursor at observation, without claiming it is the server tip.
- Scope replies to the authenticated requester. Existing fanout includes command IDs for other clients and dedup storage keys use topic plus ID. Before adding private reply data, bind stored outcomes to the authorized principal and request, recheck current access and project replay. Never broadcast raw replies. Start with visible event-derived replies to avoid a wire change.

**Live contract**

- `send` returns a synchronous local disposition of accepted, replaced, offline, stale, forbidden or busy. Accepted means admitted to the local sender. A server refusal goes to the channel's error listener. Only simulation acknowledgments establish processed input. No promise, durable outbox, optimistic reducer or replay on reconnect.
- Declare `latest` for replaceable, self-contained snapshots and previews. Key by scope, audience and stream. Do not merge private audiences. Use bounded ordered delivery for sequenced inputs, relays and discrete actions. Preserve neutral releases, overflow reporting and the existing input lease. Coalescing a press followed by release can erase a whole action. Allow latest target samples only before the simulation assigns sequence numbers.
- On reconnect discard stale live queues, sync durable state, revalidate control and request a baseline. Reject older epochs and regressing ticks. Prioritize durable traffic before handing bytes to a socket. WebSocket writes already queued cannot be retracted. The [transport](../pkgs/room-root-shared-ts/src/transport.ts) needs capacity feedback for real backpressure. Bound adapter queues by bytes and count, replace eligible pending frames and resync a persistently slow reader.

## 3. Authoring and hosting

Today [defineRoom](../pkgs/room-root-shared-ts/src/module.ts) groups initial state, handling, reduction, audience and hashing under commands. [Spaces](../libs/spaces-shared-ts/src/space-module.ts) compose game routers, device checks, reactions and effects using broad Message types. [Live ports](../pkgs/room-root-shared-ts/src/runtime.ts) also use command payloads for signals and recovery.

```ts
// Before, abbreviated
defineRoom<RoomState, Message, Message, string>({
  name, commands: { initialState, handleCommand, applyEvent, audience },
  connections, effects, live: { start }
})

// After, shared contract
const changeGame = command(ChangeGameSession, {
  reply: choiceReplyFromVisibleBatch,
  offline: eligibleWaitingMove
})
const simulation = channel({
  up: [input, requestSnapshot, claimControl],
  down: [snapshot, relayedInput, steeringChanged]
})
const space = defineRoom({
  name: 'space', initial, reduce,
  commands: [changeGame, takeControl], channels: [simulation, preview],
  predict: predictVisibleChanges
})

// Server only
const authority = serve(space, {
  access: spaceAccess, audience: eventAudience,
  decide: decideSpaceCommand,
  presence: reconcileDevices, availability: updateClocks,
  effects: { run, recover },
  live: bindSimulation(runtime)
})
const server = await host.open(authority, spaceId)
const peer = server.attach(authenticatedPeer)
await peer.receive(raw)
peer.close()
```

Descriptors wrap existing validators and preserve message names. Infer input and response types from the descriptor. Restrict descriptors to the contract and direction. For dynamic registries, validate namespaces at composition and narrow to a feature handle after a runtime check. Keep Keyword state and wire envelopes behind the adapter initially. A room with only a reducer and service commands needs no client mutation methods, simulation timer or live allocations.

The decision function receives state, decoded command and trusted context with actor, client, command ID and server time. It returns events and effects or a refusal. Keep reductions deterministic, derive scheduled work from durable state on recovery and make effect retries idempotent. Keep the existing projected command state for an active simulation. A pause must use the current court. Never let a client supply authority time or grant itself a service command.

**Keep one serialized authority.** Today [RoomServer](../pkgs/room-root-server-ts/src/room-server.ts) queues sync, commands and signals together. Slow work can delay input. Admit bounded live work before queue growth, measure queue age, and keep state transitions ordered. Revalidate grants, device and generation when work runs. Avoid concurrent mutation of the same simulation. Preserve full, authority, dependent, dependent-read and presence views, withheld sequence slots, erasure, session expiry, hibernation and the distinction between one player disconnecting and [the match becoming unavailable](../specs/room/match-recovery.feature).

Expose typed recovery operations only to the runtime. Preserve one write in flight plus the latest pending recoverable frame, conditional replacement at the expected durable sequence and generation checks after the await. Publish authoritative snapshots only after successful save. Input relays can run ahead. On failure keep the previous recoverable state, report the fault and refresh or pause. Score changes, phase boundaries and final results still use durable commands. A faster speculative snapshot mode would need explicit rollback semantics and separate product approval.

## 4. Evidence and acceptance criteria

Local Bun measurements of the current implementation. These are baselines for review, with no claim of improvement or production latency.

- [Room microbenchmark](../pkgs/room-formal-harness-ts/scripts/room-latency.ts) with in-memory test storage and eight no-op readers measured 2.2 µs p95 for 2,000 accepted counter commands. A 512-entry welcome measured 60.7 µs p95. Neither includes real socket delivery.
- [Pong latency benchmark](../libs/pong-harness-ts/scripts/room-latency.bench.ts) ran two 30 Hz senders for three seconds per synthetic write delay. With 60 ms writes it delivered 16 snapshots/s and 156.64 ms p95 input acknowledgment. Opponent relay p95 stayed at 0.11 ms. At zero injected delay it delivered 20.33 snapshots/s and 72.64 ms p95 acknowledgment. The snapshot budget is 50 ms. Saving every published frame serially makes that budget unattainable at 60 ms per write. A different method name cannot fix this.
- [Pong profile](../libs/pong-harness-ts/src/pong-room-profile.ts), seed 7331, one virtual second after warmup, 12 peers. Measured 60 ticks, 60 inputs, 20 snapshot publications, 240 snapshot deliveries, one durable event and 366,276 aggregate downlink bytes. Snapshots accounted for 170,688 bytes. Measure relays and total fanout before optimizing snapshot encoding alone.
- Preserve the [operation budgets](../pkgs/room-formal-harness-ts/tests/resource-budgets.test.ts), including one verdict read, one commit and no log read per accepted command. Preserve shared encoding for identical views. Require receipt processing proportional to the returned batch, zero ordinary state notifications per live-only frame, and bounded pending bytes per peer. Paged history alone does not bound the current in-memory log. Any compaction needs viewer-safe snapshots, invalidation and replay equivalence.

## 5. Migration and decisions

1. Add readables and correlated receipts over the existing wire. Pilot one space move and device takeover. Test immediate replies, concurrent choices, gap then welcome, duplicate replay, zero events, timeout then success, expired session and erasure. Keep the legacy client as a compatibility surface.
2. Bind existing simulation messages to typed channels. Run Pong and a discrete-input game under loss, jitter, device transfer, slow storage and slow spectators. Compare queue age, acknowledgment, opponent relay, frame age, bytes and allocations. Include real Bun and Durable Object transports before claiming production gains.
3. Split shared contract and authority behind the current module adapter. Migrate service projections and presence-only consumers. Run storage conformance, golden logs, privacy, clock recovery and formal checks before retiring legacy exports. Keep adapter, service, test and diagnostics entry points distinct. No data rewrite in the first pilot.

**Deferred** — Decide whether speculative publication is ever appropriate after settling the room contract. The current guarantee remains the default.
