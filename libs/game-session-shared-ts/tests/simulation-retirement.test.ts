import { expect, test } from 'bun:test';
import { SimulationRetirement } from '@libs/game-session-shared-ts/simulation-retirement';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  ARENA_GRACE_MS,
  type ArenaState,
  arenaCodec,
  arenaSimulation,
} from './reference-arena-game';

const TICK_MS = 1000 / arenaSimulation.timing.tickRate;
const GRACE_TICKS = Math.ceil(ARENA_GRACE_MS / TICK_MS);
const context = (tick: number) => ({
  tick,
  deltaMs: TICK_MS,
  elapsedMs: tick * TICK_MS,
  random: () => 0,
});
const riding: ArenaState = { round: 2, ticks: 0, log: [], retired: [] };
const arenaStateOf = (value: unknown): ArenaState =>
  present(arenaCodec.decode(`arena:${JSON.stringify(value)}`), 'arena state');
const beginRound = (state: unknown): ArenaState => ({
  ...arenaStateOf(state),
  retired: [],
});

test('a seat away past its grace is retired in the state the step that begins a round publishes', () => {
  const retirement = new SimulationRetirement(arenaSimulation);
  retirement.absent(['black'], 0);
  const step = retirement.wrap(beginRound);
  const due = 1 + GRACE_TICKS;
  expect(arenaStateOf(step(riding, [], context(due - 1))).retired).toEqual([]);
  expect(arenaStateOf(step(riding, [], context(due))).retired).toEqual([
    'black',
  ]);
});

test('retirement before and after a step applies each due seat once, in seat order', () => {
  const retirement = new SimulationRetirement(arenaSimulation);
  retirement.absent(['red', 'black'], 0);
  const step = retirement.wrap((state) => state);
  const after = arenaStateOf(step(riding, [], context(1 + GRACE_TICKS)));
  expect(after.retired).toEqual(['black', 'red']);
  expect(after.log.filter((entry) => entry.includes('retire'))).toHaveLength(2);
});

test('a returning seat is never retired again', () => {
  const retirement = new SimulationRetirement(arenaSimulation);
  retirement.absent(['black'], 0);
  retirement.absent([], 3);
  const step = retirement.wrap(beginRound);
  expect(
    arenaStateOf(step(riding, [], context(10 * GRACE_TICKS))).retired
  ).toEqual([]);
});
