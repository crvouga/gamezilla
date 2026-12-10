# Game API redesign

Status: proposal, revision 2. Not started. Type signatures are illustrative and have not been compiled.

Revision 2 incorporates an independent audit of revision 1 against the code. The audit's findings and what changed are in [Audit of revision 1](#audit-of-revision-1). Every new name below was searched for in `libs`, `pkgs` and `apps` and had no existing use.

## Goal

One maintainable API for defining and playing games, covering turn games (chess), hidden-information games (Battleship, Word Tiles) and realtime games (Pong, Light Cycles), that behaves the same whichever conduit carries the game.

## How games are carried today

A redesign has to serve all three. Revision 1 only knew about the first.

| Conduit | What it is | Where |
|---|---|---|
| Space game session | A fragment of the shared space room. One `game-session` module binds every game and is merged into the space room as routers. Moves are room commands. Realtime play runs in the room's one live runtime | `libs/game-session-shared-ts/src/game-definition.ts:42-58`, `libs/spaces-shared-ts/src/space-module.ts` |
| Matchmade game | Moves are sync-engine mutations on SQL rows. The `chess-match` room only republishes the accepted result and refuses everything else | `libs/game-matchmaking-shared-ts/src/play-multiplayer-move-mutation.ts`, `match-room.ts:117-136` |
| Offline | Not a separate engine. Solo play runs the same handler in the same room on the device | `libs/game-session-shared-ts/src/game-session-local.ts`, `simulation-local-session.ts` |

There is no per-game room. A game inside a session is identified by recognising its position string (`rules.recognizes`), which is why Pong prefixes its state with `pong:`.

## Problems with the current API

| # | Problem | Evidence |
|---|---|---|
| 1 | Realtime games are expressed through turn-game types | Pong supplies `GamePositionRules` with string positions and wraps its state codec in a second codec. The prefix is how the registry recognises the game; the cache exists because boards are handed a string every frame |
| 2 | Sides are chess-named everywhere | Pong translates `white`/`black` to `left`/`right` in step, result and bots. Sides must be an ordered prefix of white, black, red, blue (`game-rules.ts:178-188`) |
| 3 | `defineSimulation` takes four positional objects | `defineSimulation(mechanics, codec, timing, features)`; `RegisteredSimulation` erases every type to `unknown` |
| 4 | Game authors tune network internals | Each realtime game sets `snapshotRate`, `maxCatchUpTicks`, `maxQueuedInputs`, `maxInputLeadTicks` |
| 5 | `defineGame` has six overloads | Three differ only by `puzzleContent`; turn and realtime games are told apart by `turnAutomation?: never` |
| 6 | The realtime client is hand-wired | `connectSimulationPresentation` takes 13 options |
| 7 | Room types are bags of optional methods | Every `RoomRuntime` method is optional; `RoomModule` mixes the reducer with presence, availability and connection views |
| 8 | Three predict-then-confirm mechanisms | The room command overlay (`room-client-core.ts`), the matchmaking overlay (`game-matchmaking-client-ts/src/optimistic-commands.ts`) and the rollback timeline |
| 9 | Two calling conventions for the same rules | Chess rules are called one way by sessions (`game-session-play.ts:120-125`) and another by matchmaking (`game-matchmaking-shared-ts/src/game.ts:153-158`) |
| 10 | Ambiguous names | "checkpoint" means three things; "command" names both durable moves and throwaway realtime messages; simulation types live in `turn-game-shared-ts`; "snapshot" is both a simulation state and `room.getSnapshot()` |

## Principles

1. **A game is deterministic given its inputs and an injected random source.** This is true of the code today: rules are synchronous and no game package calls `Math.random` or `Date.now`. One exception to design for: `prepare` is async (Word Tiles loads its lexicon).
2. **Games differ in when state advances, and in who may see it.** Ticks or turns; open or hidden. These are the two axes of the API.
3. **The authority decides; a client predicts only what it can compute.** Open-information games predict. Hidden-information games and anything using server randomness wait for the authority. Prediction is a property of the game kind, not a universal mechanism.
4. **Game code is pure.** It never sees rooms, mutations, signals or tick budgets. Already true: no production game passes `own`.
5. **One definition, one client interface, whichever conduit carries the game.**
6. **Stored and wire formats do not change.** See [Compatibility](#compatibility).
7. **Each word has one meaning.**

## Vocabulary

Existing words are kept where they already have one meaning. Revision 1's "seat", "match", "host", "view", "outcome" and "absence" all collide with existing terms and are dropped. So are two candidates from this revision: "game client" (`defineGameClient` is the client-side game definition) and "carrier" (a Battleship ship).

| Term | Meaning |
|---|---|
| Side | A participant slot in a game. Existing `GameSide`. A game may name its sides (`left`, `right`) as aliases over the fixed slots |
| Position | A game's public state, encoded. Existing term, kept |
| Hidden state | State only the authority holds. A side's visible slice of it is its **hand** |
| Move | What a side plays in an open turn game |
| Proposal | What a side submits in a hidden turn game; the authority resolves it into a move |
| Input | What a side feeds into a tick. `held` or `discrete` (replaces `'commands'`) |
| Command | Durable, ordered, saved, can be refused |
| Signal | Client to room, throwaway |
| Broadcast | Room to clients, throwaway |
| Live state | What a room saves for realtime play (replaces the room's "checkpoint") |
| Tick state | A realtime game's full state at one tick, saved or sent (replaces `SimulationSnapshot` and `SimulationCheckpoint`; "snapshot" is left to `room.getSnapshot()` or retired there too) |
| Confirmed / Predicted | Last state the authority confirmed / state the client shows ahead of it |
| Conduit | How a game reaches its authority: a space session or a matchmade game |
| Game connection | A client's handle on one game being played (`GameConnection`, from `connectGame`) |

## The API

### 1. Defining a game

One function, one shape. `advance` picks the kind.

```ts
export const pong = defineGame({
  id: 'pong',
  sides: { white: 'left', black: 'right' },   // aliases over the fixed slots
  position: pongPositionCodec,                 // must keep today's `pong:` format
  options: { targetScore: intOption(1, 99, 11) },
  start: (options, random) => initialPongState(options, random),

  advance: ticks({
    rate: 60,
    input: held(pongInputCodec, PONG_NEUTRAL_INPUT),
    step: (state, inputs, context) => nextPongState(state, inputs, context),
    //    context: { tick, deltaMs, elapsedMs, random }  (Pong's serve uses random)
    phase: (state) => state.phase,             // 'countdown' | 'running' | 'completed'
    commitWhen: (state) => String(state.points), // durable commit when this changes
    releaseInputs: (state) => withNeutralPaddles(state),
    interpolate: pongInterpolation,
    predictionError: pongPredictionError,
  }),

  result: (state) => state.winner && { winner: state.winner, reason: 'score target' },
  bots: { difficulties: ['easy', 'medium', 'hard'], input: pongBot },
  whenSideLeaves: pause(),
});
```

Light Cycles differs only inside `ticks`: `input: discrete(codec, { maxPendingPerSide: 4, maxAgeTicks: 30 })`, `rounds: { current, ofInput }`, and `whenSideLeaves: carryOn({ graceMs, retire })`.

Open turn game:

```ts
export const chess = defineGame({
  id: 'chess',
  sides: ['white', 'black'],
  position: chessPositionCodec,                // FEN, unchanged
  start: () => chessStart(),

  advance: turns({
    play: (position, move, record) => chessPlay(position, move, record), // or a refusal
    legalMoves: chessLegalMoves,               // optional: Word Tiles cannot enumerate
    replay: chessReplay,
    describe: chessMoves,                      // recorded moves (uci, san)
    canWin: chessCanWin,
    turnOrder: 'rules',
  }),

  result: chessResult,
  bots: chessBots,
});
```

Hidden-information turn game. This is today's `PrivateSetupRules`, `DealtHandsRules` and `PrivateCommitRules` regrouped, not a new model:

```ts
advance: hiddenTurns({
  prepare: loadLexicon,                        // async, runs once before play
  setup: { accept, random, resolve },          // each side's private setup
  deal: (position, random) => hidden,
  hand: (hidden, side) => hand,
  proposals: (position, hand) => proposals,
  resolve: (position, proposal, hidden) => ({ move, hidden }) /* or a refusal */,
  commit: { sides, accept, resolve },          // optional simultaneous commitments
}),
```

Still open, each needing a named field: `family`, `label`, multi-side winners, `localPlayers`, the matchmaking capability (`clockChoices`, `namespace`, `notice`), history records, puzzles and puzzle-only games, turn and continuous automation.

Network tuning (`snapshotRate`, `maxCatchUpTicks`, `maxQueuedInputs`, `maxInputLeadTicks`) leaves game files. The engine derives it from the tick rate, with one optional `netcode` override.

### 2. Playing a game

One client interface over either conduit.

```ts
const game = connectGame(pong, spaceSession(room));   // or matchmadeGame(sync, id)

game.sides;                  // sides this client controls (several for local players)
game.phase();                // 'configuring' | 'countdown' | 'running' | 'paused'
                             // | 'completed' | 'abandoned' | 'cancelled'
game.stale();
game.predicted(nowMs);       // what to draw
game.confirmed();            // last authority-confirmed state
game.hand(); game.setup(); game.commitment();   // this client's private slices
game.at(ply);                // review an earlier position (turn games)

game.play(side, moveOrInput);   // turns: resolves to 'accepted' or a refusal
game.release();                 // ticks: drop held inputs
game.ready(setup); game.commit(commitment);

game.session.resign(); game.session.offerDraw(); game.session.claimWin();
game.session.claim(side); game.session.reclaim(); game.session.rematch();

game.subscribe(listener);
game.close();
```

What sits behind `predicted()`:

| Kind | Mechanism |
|---|---|
| Ticks | Rollback timeline |
| Open turns in a space session | The room command overlay, unchanged. It serves every space command and stays |
| Open turns in a matchmade game | The matchmaking overlay |
| Hidden turns | No prediction; `predicted()` equals `confirmed()` with a pending marker |

One interface, three existing mechanisms. Merging the mechanisms is not a goal of this redesign.

### 3. The room

The room serves spaces, matchmaking and others, not only games. The game layer contributes a session module to it; there is no `gameRoom(game)`.

```ts
defineRoom({
  name,
  commands: { initialState, handleCommand, applyEvent, audience, hash },
  effects: { recover, handlers },               // bots, clocks, stand-ins, expiry
  connections: { view, presenceCommand, availabilityChange },
  live: { start: (ports: LiveRoomPorts) => LiveRoomRuntime },
});

type LiveRoomPorts = {
  broadcast(message, audience?): void;
  commitCommand(id, command): Promise<void>;
  saveLiveState(state): Promise<boolean>;
  clock; timers; enqueue; onError;
};

type LiveRoomRuntime = {
  receiveSignal(signal, identity, actor): RoomError | null;
  stateChanged(state): void;                    // was update: sees every committed state
  projectState?(state): State;                  // was project: state commands are handled against
  recoverCommand?(state, liveState): Command | null;  // was recover
  presenceChanged?(actors): void;
  dispose(): void;
};
```

The lanes are coupled on purpose: the live runtime observes committed state and can rewrite the state commands are handled against. The API names that coupling instead of hiding it.

## Compatibility

These are fixed. The redesign is an API over them, not a change to them.

- Session state is a strict schema with `fen`, `moves[{uci, san}]`, `white/black/red/blue` keys and a history of past sessions (`game-session-state.ts:50-113`).
- Wire inputs are keyed by side (`simulation-messages.ts:27-43`).
- Puzzles and game records take position strings (`game-puzzles.ts`, `game-matchmaking-shared-ts/src/game-record.ts`).
- 55 non-test call sites find a game from its position (`forPosition`, `turnsForPosition`).

Consequences: side names are aliases, never new stored keys. Every `position` codec must round-trip today's strings. `recognizes` stays until a game id is persisted alongside the position, which needs its own versioned migration.

## What changes and what stays

| Changes | Stays |
|---|---|
| One `defineGame` shape with `ticks` / `turns` / `hiddenTurns` | Rule functions themselves, regrouped and renamed |
| Typed side aliases; no hand translation | Fixed `white/black/red/blue` slots in storage and on the wire |
| Network tuning out of game files | The rollback engine |
| One `GameConnection` over both conduits | Space sessions, matchmaking mutations, the room command overlay |
| One calling convention for rules | Stored and wire formats |
| Room grouped into `commands` / `effects` / `connections` / `live` | Room behaviour |
| Vocabulary | |

## Migration

1. Vocabulary rename (mechanical, no behaviour change).
2. New `defineGame` as an adapter that produces today's `GameRules` and `RegisteredSimulation`. Migrate one game at a time, Pong first.
3. `GameConnection` as a facade over the existing session and matchmaking clients; move boards onto it one at a time.
4. Room regrouping.
5. Only then remove the old surface. Persisting a game id beside the position is a separate, versioned change.

## Audit of revision 1

An independent reviewer with no prior context read revision 1 against the code. Its main claims were spot-checked and held.

| Finding | Change in revision 2 |
|---|---|
| Matchmade games are sync-engine mutations, not room commands. Revision 1 had no place for them | "Conduit" concept; `GameConnection` covers both |
| No per-game room. Sessions are a fragment of the space room, keyed by position string | `gameRoom(game)` removed; `recognizes` kept; Compatibility section |
| The two room lanes are coupled (`update`, `project`, `recover`), and effects, availability and connection views were missing | `effects` and `connections` groups; coupling named in `LiveRoomRuntime` |
| Hidden information is public position plus authority-only hidden state, with proposals the authority resolves. Not a `view`. Clients do not predict these. `legalMoves` is not always computable | `hiddenTurns`; prediction per kind; `legalMoves` optional |
| `step(state, inputs, tick)` cannot express Pong (serve uses `context.random`). `phase`, `checkpointKey`, `resetInputs`, `rounds`, `maxAgeTicks`, `predictionError` are game facts, not network tuning | `step` takes a context; those fields kept under clearer names |
| Persisted formats block "compile down, then delete" | Compatibility section; migration reordered |
| `Match` lacked lobby, resign, draw, claim, commit, setup, local-player input, hand reads, review by ply and several phases | `GameConnection` extended |
| Offline is already the online engine run locally | `offlineHost` removed |
| "Match", "Host", "Seat", "Snapshot", "view", "outcome", "absence", "Authority", "setup" collide with existing terms | Vocabulary rewritten around existing words |
| Problem table: overloads are six, options are 13, there are three prediction mechanisms, Light Cycles sets no `resetInputs` | Table corrected |

Checked and found sound: sides are chess-named; `RegisteredSimulation` erases types; room types are optional-method bags; names are ambiguous; rules are synchronous with injected randomness; open-information moves are already predicted by the client reducer.

## Not yet checked

- Puzzle packages (`game-puzzle-*`, `PUZZLE_SESSIONS`, content trails), sync-engine internals, room adapters, `apps/`, board components, harness conformance suites.
- Whether one `GameConnection` can hide the difference between a room command and a `requiresOnline` mutation without leaking pending and offline behaviour.
