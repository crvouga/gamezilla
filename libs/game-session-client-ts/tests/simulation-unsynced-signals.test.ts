import { expect, test } from 'bun:test';
import {
  connectSimulationPresentation,
  type SimulationPresentation,
} from '@libs/game-session-client-ts/simulation-presentation-session';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { raceGame } from './reference-race-game';
import { virtualFrames } from './virtual-frames';

type Options = Parameters<typeof connectSimulationPresentation>[0];

function interruptedCourt(revision: number, paused: boolean) {
  const time = createHarnessClock();
  let ready = true;
  let receive: Parameters<Options['subscribeSignal']>[0] = () => {};
  let roomChanged = () => {};
  let view: SimulationPresentation = {
    position: null,
    paused: true,
    stale: true,
  };
  const sent: unknown[] = [];
  const connection = connectSimulationPresentation({
    simulation: raceGame.registration.simulation!,
    ...time,
    frames: virtualFrames(time),
    generation: () => 'race:1',
    isReady: () => ready,
    send: (message) => {
      sent.push(message);
      return 'signal';
    },
    subscribeSignal: (listener) => {
      receive = listener;
      return () => {};
    },
    subscribeRoom: (listener) => {
      roomChanged = listener;
      return () => {};
    },
    measure: () => {},
    changed: (next) => {
      view = next;
    },
  });
  const court = (currentRevision: number, isPaused: boolean) =>
    SimulationStateChanged({
      version: 1,
      epoch: 'race:1',
      revision: currentRevision,
      tick: 2,
      paused: isPaused,
      state: raceGame.registration.rules.initial(),
      acknowledged: {},
    });
  try {
    receive(court(1, false));
    time.clock.advance(20);
    const position = view.position;
    expect(position).not.toBeNull();
    expect(connection.replica.control('white', 1)).toBe(true);
    ready = false;
    roomChanged();
    const before = sent.length;
    receive(court(revision, paused));
    time.clock.advance(20);
    expect(view).toEqual({ position, paused: true, stale: true });
    expect(connection.replica.control('white', 7)).toBe(false);
    expect(sent).toHaveLength(before);
    ready = true;
    roomChanged();
    time.clock.advance(20);
    expect(view).toEqual({ position, paused: true, stale: true });
    receive(court(revision + 1, false));
    time.clock.advance(20);
    expect(view.stale).toBe(false);
    expect(view.paused).toBe(false);
    expect(connection.replica.control('white', 2)).toBe(true);
  } finally {
    connection.dispose();
  }
  expect(time.clock.pendingOneShotCount()).toBe(0);
}

test('unconfirmed running signals cannot restore controls during disconnection', () => {
  // regression: simulation-unsynced-signal-restores-controls
  interruptedCourt(2, false);
});

test('recovery requires synchronization before accepting any court', () => {
  assertProperty(
    'unsynchronized delivery never restores a live court or controls',
    fc.property(
      fc.integer({ min: 2, max: 10000 }),
      fc.boolean(),
      (revision, paused) => interruptedCourt(revision, paused)
    )
  );
});
