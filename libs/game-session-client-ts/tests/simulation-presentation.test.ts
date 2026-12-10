import { expect, test } from 'bun:test';
import type { SimulationPresentation } from '@libs/game-session-client-ts/simulation-presentation-session';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { connectRaceCourt } from './race-court';
import { raceGame } from './reference-race-game';

function snapshot(
  epoch: string,
  paused: boolean,
  tick = 2,
  state = raceGame.registration.rules.initial()
) {
  return SimulationStateChanged({
    version: 1,
    epoch,
    revision: tick - 1,
    tick,
    paused,
    state,
    acknowledged: {},
  });
}

test.each(['generation change', 'room resynchronization'] as const)(
  'a fresh running court resynchronizes after %s',
  (cause) => {
    const time = createHarnessClock();
    let generation = 'race:1';
    let ready = true;
    let view: SimulationPresentation = {
      position: null,
      paused: true,
      stale: true,
    };
    const requests: string[] = [];
    const position = raceGame.registration.rules.initial();
    const { connection, listeners } = connectRaceCourt(time, {
      generation: () => generation,
      isReady: () => ready,
      requests,
      changed: (next) => (view = next),
    });
    try {
      connection.refresh();
      listeners.receive(snapshot(generation, false));
      time.clock.advance(20);
      expect(view).toMatchObject({ paused: false, stale: false });
      const running = view.position;
      expect(running).not.toBeNull();
      if (cause === 'generation change') {
        listeners.receive(snapshot('race:2', true));
        generation = 'race:2';
      } else {
        ready = false;
        listeners.roomChanged();
        ready = true;
      }
      listeners.roomChanged();
      expect(requests).toEqual(['race:1', generation]);
      expect(connection.replica.control('white', 1)).toBe(false);
      time.clock.advance(20);
      expect(view).toEqual({ position: running, paused: true, stale: true });
      listeners.receive(snapshot(generation, true));
      time.clock.advance(20);
      expect(view).toEqual({ position, paused: true, stale: false });
      listeners.roomChanged();
      expect(requests).toHaveLength(2);
    } finally {
      connection.dispose();
    }
    expect(time.clock.pendingOneShotCount()).toBe(0);
  }
);

test('a court that became ready by its own refresh keeps the held input on the next room change', () => {
  // regression: local-court-readiness-drops-held-input
  const time = createHarnessClock();
  const generation = 'race:1';
  let ready = false;
  const requests: string[] = [];
  const inputs: number[] = [];
  const { connection, listeners } = connectRaceCourt(time, {
    generation: () => generation,
    isReady: () => ready,
    requests,
    inputs,
  });
  try {
    listeners.roomChanged();
    ready = true;
    connection.refresh();
    listeners.receive(snapshot(generation, false));
    expect(connection.replica.control('white', 1)).toBe(true);
    listeners.roomChanged();
    time.clock.advance(100);
    expect(requests).toEqual([generation]);
    expect(inputs.length).toBeGreaterThan(0);
  } finally {
    connection.dispose();
  }
  expect(time.clock.pendingOneShotCount()).toBe(0);
});

test('a refresh keeps the control a player is still holding', () => {
  // regression: simulation-refresh-drops-held-control
  const time = createHarnessClock();
  let ready = false;
  const held: number[] = [];
  const requests: string[] = [];
  const { connection, listeners } = connectRaceCourt(time, {
    generation: () => 'race:1',
    isReady: () => ready,
    requests,
    inputs: held,
  });
  try {
    listeners.roomChanged();
    ready = true;
    listeners.receive(snapshot('race:1', false));
    expect(connection.replica.control('white', 7)).toBe(true);
    for (let ms = 0; ms < 100; ms += 10) time.clock.advance(10);
    expect(held.length).toBeGreaterThan(0);
    listeners.roomChanged();
    expect(requests).toHaveLength(1);
    listeners.receive(snapshot('race:1', false, 9));
    const before = held.length;
    for (let ms = 0; ms < 200; ms += 10) time.clock.advance(10);
    expect(held.length).toBeGreaterThan(before);
  } finally {
    connection.dispose();
  }
});

test('a court that has not moved is not encoded again on every refresh', () => {
  const time = createHarnessClock();
  const race = present(
    raceGame.registration.simulation,
    'raceGame.registration.simulation'
  );
  const encoded: unknown[] = [];
  const views: SimulationPresentation[] = [];
  const { connection, listeners } = connectRaceCourt(time, {
    generation: () => 'race:1',
    isReady: () => true,
    changed: (view) => views.push(view),
    simulation: {
      ...race,
      codec: {
        ...race.codec,
        encode: (state) => {
          encoded.push(state);
          return race.codec.encode(state);
        },
      },
    },
  });
  try {
    connection.refresh();
    listeners.receive(snapshot('race:1', true));
    for (let ms = 0; ms < 500; ms += 10) time.clock.advance(10);
    expect(views.length).toBeGreaterThan(20);
    expect(views.at(-1)).toEqual({
      position: raceGame.registration.rules.initial(),
      paused: true,
      stale: false,
    });
    expect(encoded).toHaveLength(1);
    const moved = 'race-live:{"distance":5,"luck":0,"inputs":[]}';
    listeners.receive(snapshot('race:1', true, 3, moved));
    for (let ms = 0; ms < 100; ms += 10) time.clock.advance(10);
    expect(encoded).toHaveLength(2);
    expect(views.at(-1)?.position).toBe(moved);
  } finally {
    connection.dispose();
  }
});
