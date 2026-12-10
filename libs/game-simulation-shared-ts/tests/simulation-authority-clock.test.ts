import { expect, test } from 'bun:test';
import { SimulationAuthorityClock } from '@libs/game-simulation-shared-ts/simulation-authority-clock';

test('the authority tick follows the fastest recent arrival, so delayed snapshots never pull it back', () => {
  const clock = new SimulationAuthorityClock(60);
  expect(clock.started()).toBe(false);
  clock.arrive(60, 1000);
  expect(clock.tick(1000)).toBeCloseTo(60);
  clock.arrive(63, 1100);
  expect(clock.tick(1100)).toBeCloseTo(60 + 100 / (1000 / 60));
  clock.arrive(66, 1050);
  expect(clock.tick(1050)).toBeCloseTo(66);
  expect(clock.tick(1100)).toBeCloseTo(66 + 3);
});

test('a silence longer than a second restarts the estimate from the next arrival', () => {
  const clock = new SimulationAuthorityClock(60);
  clock.arrive(60, 1000);
  clock.arrive(61, 2500);
  expect(clock.tick(2500)).toBeCloseTo(61);
  clock.reset();
  expect(clock.started()).toBe(false);
});
