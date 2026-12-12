# Room public API

A room owns one topic, its replicated state, the authenticated roster and the connection. A game adapter decides which actions need durable confirmation and which expire with the current simulation. A space can switch from chess to Pong without replacing its room.

## Migration

| Before | Current API | Why |
| --- | --- | --- |
| Nested `commands.initialState`, `handleCommand`, `applyEvent` | `defineRoom({ name, initial, decide, reduce })` | Prediction, authority and replay share the same rules. |
| `getSnapshot()` with `RoomMetaAttr` | `state`, `confirmed`, `status`, `roster`, `history` | Connection changes can update a banner independently of the board. |
| Whole-room subscription | `watch(select, listener, options)` | Observers choose the value and equality check they need. |
| `dispatch()` and global command results | `command(message)` returns a receipt | Concurrent commands and synchronous replies stay correlated. |
| `sendSignal()` and `subscribeSignal()` | `live.send(message)`, `live.on(tag, listener)` | Transient input bypasses prediction, the durable queue and event history. |
| Explicit initial hydration and repeated peer identity | `server.ready`, `server.attach(...)` | A bound peer carries its authenticated identity through the connection lifetime. |
| `untilSynced()`, `destroy()` | `whenReady(options)`, `close()` | Local availability, synchronization and shutdown are separate operations. |

## Authoring

Import `defineRoom` from `@pkgs/room-root-shared-ts/module`. Supply pure domain functions. The optional hooks are `hash`, `audience`, `connections`, `effects` and `live`.

```ts
const match = defineRoom({
  name: 'match',
  initial: initialMatch,
  decide: decideMove,
  reduce: applyMatchEvent,
})
```

`decide(state, command, identity)` returns events and optional effects or a refusal. `reduce(state, event)` produces the next state. Use the command timestamp for clocks. The server supplies the authoritative time and actor. Keep side effects outside replay. Audience rules determine which entries each participant can see.

## Opening and observing

The session owner supplies transport, storage, identity and time through `RoomClient.open(config)` from `@pkgs/room-root-client-ts/room-client`. Spaces already manages sharing and transport replacement. Feature code consumes that instance. A second pool would create competing owners for the same topic.

```ts
const room = await RoomClient.open(config)
const stop = room.state.watch(selectBoard, renderBoard, { immediate: true })
const stopStatus = room.status.watch(s => s.isSynced, renderConnection)
await room.whenReady({ signal, timeoutMs: 5000 })
```

Opening hydrates local data and starts the connection. A successful ready wait means the client has synchronized. Its default deadline is two seconds. An abort, close or deadline rejects that wait.

Each readable supports `read()`, `watch(listener, options?)` and `watch(selector, listener, options?)`. Watches return a stop function. They default to future changes and `Object.is` equality. Supply `equal` for a custom comparison. Treat returned values as immutable.

- `state` includes optimistic changes. `confirmed` contains the committed projection.
- `status` exposes `isConnected`, `isSynced`, `hasSyncedState`, `hasRoster`, `closed` and `lastError`.
- `roster` contains the visible actors. An empty roster and an unavailable roster differ through `hasRoster`.
- `history` materializes a cached array of visible entries on demand. Reading it after each commit scales with history length. Use selectors or receipts in gameplay.

## Durable decisions

```ts
const receipt = room.command(ChangeGameSession(choice))
const result = await receipt.wait({ signal, timeoutMs: 15_000 })
switch (result.kind) {
  case 'committed':
    return interpretChoice(result.entries, receipt.id)
  case 'refused':
    return showRefusal(result.source, result.error)
  case 'unknown':
    return showUnconfirmed(result.reason)
}
```

Message tags already describe and validate payloads. Use the same callable tags throughout a feature. The room allocates a receipt before sending. A local refusal returns a null ID and an error. An accepted local command has an ID and can remain queued offline.

A committed result includes the visible event batch and `throughSeq`. An empty batch is valid. A game can commit a decision declining a move, so its adapter interprets the events. A sequence gap triggers resynchronization. Deduplicated replay can complete the original receipt without applying the same event twice.

A wait has no deadline unless supplied. Timeout and abort end that observation only. Call `wait()` again on the same receipt to observe a later outcome. Closing the client or invalidating its cache ends outstanding receipts with an unknown outcome. Receipts live in memory. The outbox can survive a restart independently. Game-session starts its offline move deadline after synchronization.

## Live play

```ts
const stopFrames = room.live.on(Frame, drawFrame)
const stopErrors = room.live.onError(({ id, error }) => handleInputError(id, error))
const id = room.live.send(Input({ axis }))
```

Here `Frame` and `Input` are example feature tags. The returned ID correlates errors. It carries no delivery guarantee. A closed, disconnected or unsynchronized room, or a preparation hook declining the input, returns null. Live messages have no durable retry. Use `live.watch(listener)` for adapters that route multiple message envelopes.

Game adapters own tick rate, input coalescing, stale input rejection, prediction and recovery. Keep frame updates in the simulation. Use durable commands for match creation, accepted turns and final results. Transport buffering still matters under congestion.

## Hosting and shutdown

```ts
const server = new RoomServer(config)
await server.ready
const peer = server.attach({ id, actor, grants, send })
await peer.receive(raw)
peer.close()
```

Import `RoomServer` from `@pkgs/room-root-server-ts/room-server`. Readiness covers restoration and work queued by live startup. Use `reload()` for explicit serialized recovery. Authenticate before attaching. A stateless gateway can recover the current route through `server.peer(id, identity)`. A detached handle cannot submit work for a replacement connection. Trusted service injection stays on the host.

Stop feature watchers when their owner unmounts. Only the session owner closes the room. `close()` is synchronous and idempotent. Await `room.persistence.flush()` when a local write barrier is required. The recovery adapter uses `persistence.load()` and `save(payload)`. Inspect `diagnostics.sequence()` and `pendingIds()` in tooling.

### Realtime performance and recovery

The shared simulation keeps at most two broadcast saves in flight and one pending frame. When storage falls behind, the newest pending frame replaces the previous one. Direct replies serialize with broadcasts. Local sessions keep one save in flight. A frame can reach a client only after its recovery write succeeds.

The runtime passes the snapshot revision to `saveLiveState(payload, revision)`. Storage atomically checks the room log sequence and rejects stale or repeated revisions at that sequence. Keep revisions increasing until a durable log entry advances the sequence. Use one ordering strategy per stream. Omitting the revision serializes saves. A late completion cannot rewind the published frame.

For games, use the shared simulation binding. It handles those revisions, batches inputs at fixed ticks, and lets connected players steer when the host disconnects if the game keeps running. Device ownership, permissions and the server still govern input. Use the Pong room latency benchmark for storage delay and the Light Cycles room profile for fanout under network faults.
