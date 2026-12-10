import { expect, test } from 'bun:test';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import { SimulationReplica } from '@libs/game-simulation-shared-ts/simulation-replica';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { continuousRaceGame } from './reference-continuous-game';

test('presentation runs ahead of the latest snapshot, never falls behind what it showed, and restarts with a new game', () => {
  const time = createHarnessClock();
  const simulation = present(
    continuousRaceGame.registration.simulation,
    'continuousRaceGame.registration.simulation'
  );
  const replica = new SimulationReplica({
    simulation,
    clock: time.clock,
    send: () => null,
    measure: () => {},
    origin: () => ({ seed: 'race:1', bots: [] }),
  });
  const tickMs = 1000 / simulation.timing.tickRate;
  const distanceOf = () => {
    const state = replica.sample();
    if (state === null || typeof state !== 'object' || !('distance' in state))
      throw new Error('nothing presented');
    return Number(state.distance);
  };
  const receive = (tick: number, epoch = 'race:1') => {
    expect(
      replica.receive(
        SimulationStateChanged({
          version: 1,
          epoch,
          revision: tick + 1,
          tick,
          paused: false,
          state: simulation.codec.encode({
            distance: tick * tickMs,
            luck: 0,
            inputs: [],
          }),
          acknowledged: {},
        }),
        epoch
      )
    ).toBe(true);
  };
  receive(27);
  expect(distanceOf()).toBeCloseTo(30 * tickMs);
  time.clock.advance(6 * tickMs);
  expect(distanceOf()).toBeCloseTo(36 * tickMs);
  receive(30);
  expect(distanceOf()).toBeCloseTo(36 * tickMs);
  time.clock.advance(tickMs);
  expect(distanceOf()).toBeCloseTo(37 * tickMs);
  receive(0, 'race:2');
  expect(distanceOf()).toBeCloseTo(3 * tickMs);
});
