import { expect, test } from 'bun:test';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import {
  RequestSimulationSnapshot,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { continuousRaceGame } from './reference-continuous-game';
import { liveSessionRoom } from './reference-live-session-room';

type SimulationPayload = ReturnType<typeof SimulationStateChanged>['payload'];

const FRAME_MS = 1000 / 60;

function trackLatestSnapshot(local: LocalSimulationSession) {
  let latest: SimulationPayload | null = null;
  const unsubscribe = local.subscribe((message) => {
    if (SimulationStateChanged.is(message)) latest = message.payload;
  });
  const current = () => {
    if (latest === null) throw new Error('snapshot missing');
    return latest;
  };
  return { current, unsubscribe };
}

async function advanceFrames(
  local: LocalSimulationSession,
  advanceClock: () => void,
  frames: number
): Promise<void> {
  for (let index = 0; index < frames; index++) {
    advanceClock();
    await local.flush();
  }
}

function submitSeatInput(
  local: LocalSimulationSession,
  epoch: string,
  playerId: GameSide,
  value: number
): void {
  expect(
    local.send(
      SubmitSimulationInput({
        version: 1,
        epoch,
        playerId,
        sequence: 1,
        tick: 1,
        value,
      })
    )
  ).not.toBeNull();
}

test('an offline creator uses the shared execution controller and keeps a completed bot game on return', async () => {
  const rig = await liveSessionRoom(true);
  const alice = await rig.connect('alice');
  const rules = createTurnGames([continuousRaceGame.registration]);
  present(
    rig.transports.get('alice'),
    "rig.transports.get('alice')"
  ).closeFromServer();
  let sequence = 0;
  const errors: unknown[] = [];
  const local = new LocalSimulationSession({
    room: alice,
    owner: 'alice',
    rules,
    ...rig,
    createId: () => `local-${++sequence}`,
    onError: (error) => errors.push(error),
  });
  try {
    await local.flush();
    expect({
      errors,
      game: GameSessionsAttr.from(alice.state.read()).current,
    }).toMatchObject({ errors: [], game: { execution: { generation: 1 } } });
    const { current, unsubscribe } = trackLatestSnapshot(local);
    expect(
      local.send(RequestSimulationSnapshot({ version: 1 }))
    ).not.toBeNull();
    await local.flush();
    expect(current().tick).toBe(0);
    submitSeatInput(local, current().epoch, 'white', 4);
    await advanceFrames(local, () => rig.clock.advance(FRAME_MS), 70);
    const finished = present(
      GameSessionsAttr.from(alice.state.read()).current,
      'GameSessionsAttr.from(alice.state.read()).current'
    );
    expect(finished.status).toBe('completed');
    expect(finished.moves).toEqual([]);
    expect(finished.fen).toContain('1:white:1:4');
    expect(finished.fen).toContain(':black:');
    expect(rig.current().status).toBe('active');
    expect(rig.clock.pendingOneShotCount()).toBe(0);
    unsubscribe();
    await present(
      rig.transports.get('alice'),
      "rig.transports.get('alice')"
    ).connect();
    await alice.whenReady();
    await rig.settle();
    await local.flush();
    expect(rig.current().status).toBe('completed');
    expect(rig.current().fen).toBe(finished.fen);
    expect(errors).toEqual([]);
    expect(rig.errors).toEqual([]);
  } finally {
    local.dispose();
    rig.dispose();
  }
});

test('two seats on one device have independent input sequences and never acquire a second human identity', async () => {
  const rig = await liveSessionRoom('players');
  const alice = await rig.connect('alice');
  present(
    rig.transports.get('alice'),
    "rig.transports.get('alice')"
  ).closeFromServer();
  const errors: unknown[] = [];
  const local = new LocalSimulationSession({
    room: alice,
    owner: 'alice',
    rules: createTurnGames([continuousRaceGame.registration]),
    ...rig,
    createId: () => 'control',
    onError: (error) => errors.push(error),
  });
  try {
    await local.flush();
    const { current } = trackLatestSnapshot(local);
    local.send(RequestSimulationSnapshot({ version: 1 }));
    await local.flush();
    for (const [side, value] of [
      ['white', 3],
      ['black', 7],
    ] as const)
      submitSeatInput(local, current().epoch, side, value);
    rig.clock.advance(50);
    await local.flush();
    local.send(RequestSimulationSnapshot({ version: 1 }));
    await local.flush();
    expect(current().tick).toBe(3);
    expect(current().acknowledged).toEqual({ black: 1, white: 1 });
    expect(current().state).toContain('1:white:1:3');
    expect(current().state).toContain('1:black:1:7');
    expect(
      present(
        GameSessionsAttr.from(alice.state.read()).current,
        'GameSessionsAttr.from(alice.state.read()).current'
      ).black
    ).toEqual({
      kind: 'local',
      person: '',
    });
    expect(errors).toEqual([]);
  } finally {
    local.dispose();
    rig.dispose();
  }
});

test('closing a local controller saves its latest tick before the next controller opens', async () => {
  const rig = await liveSessionRoom('players');
  const alice = await rig.connect('alice');
  const errors: unknown[] = [];
  let next = 0;
  const options = {
    room: alice,
    owner: 'alice',
    rules: createTurnGames([continuousRaceGame.registration]),
    ...rig,
    createId: () => `local-${++next}`,
    onError: (error: unknown) => errors.push(error),
  };
  let local = new LocalSimulationSession(options);
  try {
    await local.flush();
    rig.clock.advance(50);
    await local.flush();
    local.dispose();
    await alice.persistence.flush();
    local = new LocalSimulationSession(options);
    await local.flush();
    const snapshots: SimulationPayload[] = [];
    local.subscribe((message) => {
      if (SimulationStateChanged.is(message)) snapshots.push(message.payload);
    });
    local.send(RequestSimulationSnapshot({ version: 1 }));
    await local.flush();
    expect(snapshots.at(-1)).toMatchObject({ tick: 3 });
    expect(
      JSON.parse(
        present(snapshots.at(-1), 'snapshots.at(-1)').state.slice(
          'race-live:'.length
        )
      )
    ).toMatchObject({ distance: 50 });
    expect(errors).toEqual([]);
  } finally {
    local.dispose();
    rig.dispose();
  }
});
