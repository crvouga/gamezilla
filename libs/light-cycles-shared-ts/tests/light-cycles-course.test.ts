import { expect, test } from 'bun:test';
import { resolveMovement } from '@libs/light-cycles-shared-ts/light-cycles-collision';
import { lightCyclesConfig } from '@libs/light-cycles-shared-ts/light-cycles-config';
import {
  courseLayout,
  gateExit,
} from '@libs/light-cycles-shared-ts/light-cycles-course';
import {
  lightCyclesDuelShared,
  lightCyclesQuadShared,
  lightCyclesTrioShared,
} from '@libs/light-cycles-shared-ts/light-cycles-game';
import { stepCell } from '@libs/light-cycles-shared-ts/light-cycles-heading';
import {
  lightCyclesPositionCodec,
  lightCyclesStart,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import { retireLightCyclesRider } from '@libs/light-cycles-shared-ts/light-cycles-retire';
import {
  finishLightCyclesRound,
  startNextLightCyclesRound,
} from '@libs/light-cycles-shared-ts/light-cycles-round';
import {
  openCellIndex,
  stepDistances,
} from '@libs/light-cycles-shared-ts/light-cycles-space';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { createLightCyclesStep } from '@libs/light-cycles-shared-ts/light-cycles-step';
import { present } from '@pkgs/assert-root-shared-ts/present';

const config = lightCyclesConfig();
const step = createLightCyclesStep(config);
const context = {
  tick: 3,
  elapsedMs: 100,
  deltaMs: 1000 / 30,
  random: () => 0,
};
const variants = [
  lightCyclesDuelShared,
  lightCyclesQuadShared,
  lightCyclesTrioShared,
];

test('all match choices compose, round-trip in the registered simulation and reset to classic', () => {
  for (const { registration } of variants) {
    const { rules } = registration;
    const simulation = present(registration.simulation, 'simulation');
    const options = present(rules.configuration, 'options');
    let position = rules.initial();
    expect(position).toContain(':L1;');
    for (const choice of [
      'gates',
      'circuit',
      'overtime',
      '5',
      'walls',
      'open',
      'gates',
      'circuit',
      'standard',
      'open',
      'walls',
      '3',
    ]) {
      position = present(options.apply(position, choice), 'configuration');
      const state = present(
        simulation.codec.decode(position),
        'simulation state'
      );
      expect(simulation.codec.encode(state)).toBe(position);
      expect(options.restart(position)).toBe(position);
      if (choice === '5')
        expect(state).toMatchObject({
          gates: true,
          circuit: true,
          overtime: true,
          targetScore: 5,
        });
    }
    expect(position).toBe(rules.initial());
    expect(options.apply(position, 'unlisted')).toBeNull();
    expect(rules.recognizes(position.replace(':L1;', ':L2Z;'))).toBe(false);
  }
});

test('every rotation leaves ten starting steps clear and barriers cannot contain trails', () => {
  const layouts = new Set<string>();
  let state: LightCyclesState = { ...lightCyclesStart(4, 3), circuit: true };
  for (let round = 1; round <= 12; round++) {
    const track = present(courseLayout(state), 'track');
    layouts.add(track.name);
    for (const rider of state.riders) {
      let cell = stepCell(rider, rider.heading);
      for (let i = 0; i < 10; i++) {
        expect(openCellIndex(state, cell)).not.toBeNull();
        cell = stepCell(cell, rider.heading);
      }
    }
    for (const index of track.solid) {
      expect(track.solid.has(state.trails.length - 1 - index)).toBe(true);
      const target = { x: index % 40, y: Math.floor(index / 40) };
      expect(openCellIndex(state, target)).toBeNull();
      expect(
        resolveMovement(state, [{ seat: 'white', ...target }]).outcomes[0]
          ?.crash
      ).toBe('wall');
    }
    state = startNextLightCyclesRound(state, config);
  }
  expect(layouts.size).toBe(3);
  const codec = lightCyclesPositionCodec(4);
  const start = lightCyclesStart(4, 3);
  const encoded = codec.encode({
    ...start,
    phase: 'running',
    trails: start.trails.slice(0, 332) + '0' + start.trails.slice(333),
  });
  expect(codec.decode(encoded.replace(':L1;', ':L2C;'))).toBeNull();
});

test('only marked openings connect opposite edges and bot pathfinding uses the same shortcut', () => {
  const arena = { ...lightCyclesStart(2, 3), gates: true } as const;
  for (const [x, y, toX, toY] of [
    [-1, 10, 39, 10],
    [40, 17, 0, 17],
    [16, -1, 16, 27],
    [23, 28, 23, 0],
    [-1, 9, -1, 9],
    [24, 28, 24, 28],
  ] as const)
    expect(gateExit(arena, { x, y })).toEqual({ x: toX, y: toY });
  expect(stepDistances(arena, [{ x: 0, y: 14 }])[599]).toBe(1);
  expect(
    resolveMovement(arena, [{ seat: 'white', x: 40, y: 18 }]).outcomes[0]?.crash
  ).toBe('wall');
});

function gateRace(count: 2 | 3 | 4, swap = false): LightCyclesState {
  const start = lightCyclesStart(count, 3);
  const cells = start.trails.split('');
  const riders = start.riders.map((rider, i) => {
    if (i > 1) return rider;
    const x = i === 0 ? 0 : swap ? 39 : 38;
    cells[14 * 40 + x] = String(i);
    return { ...rider, x, y: 14, heading: 'up' as const };
  });
  return {
    ...start,
    gates: true,
    circuit: true,
    phase: 'running',
    phaseTick: 2,
    trails: cells.join(''),
    riders,
  };
}

for (const count of [2, 3, 4] as const) {
  test(`a gate arrival and a local turn collide simultaneously in ${count}-rider play`, () => {
    for (const swap of [true, false]) {
      const state = gateRace(count, swap);
      const commands = state.seats.slice(0, 2).map((playerId, index) => ({
        playerId,
        tick: 3,
        sequence: 1,
        value: {
          round: 1,
          heading: index === 0 ? ('left' as const) : ('right' as const),
        },
      }));
      const next = step(state, commands, context);
      expect(step(state, commands.toReversed(), context)).toEqual(next);
      const cause = swap ? 'trail' : 'contested';
      expect(next.crashes.map((c) => c.cause)).toEqual([cause, cause]);
      expect(next.roundWinner).toBe(
        count === 2 ? 'draw' : count === 3 ? 'red' : null
      );
      const codec = lightCyclesPositionCodec(count);
      expect(codec.decode(codec.encode(next))).toEqual(next);
    }
  });
}

function win(state: LightCyclesState, seat: string) {
  let round = state;
  for (const side of state.seats)
    if (side !== seat) round = retireLightCyclesRider(round, side);
  return finishLightCyclesRound(round);
}

test('overtime needs a two-win margin over the closest rival, even beyond target', () => {
  const codec = lightCyclesPositionCodec(3);
  let state: LightCyclesState = {
    ...lightCyclesStart(3, 2),
    overtime: true,
    circuit: true,
    gates: true,
  };
  for (const side of ['white', 'red', 'white', 'red', 'white']) {
    const result = win(state, side);
    expect(result.phase).toBe('round-over');
    expect(codec.decode(codec.encode(result))).toEqual(result);
    state = startNextLightCyclesRound(result, config);
  }
  const final = win(state, 'white');
  expect(final.scores).toEqual([4, 0, 2]);
  expect(() => codec.encode({ ...final, scores: [5, 0, 1] })).toThrow();
  expect(final.result).toEqual({ winner: 'white', reason: 'target score' });
  expect(codec.decode(codec.encode(final))).toEqual(final);
  expect(() => codec.encode({ ...state, scores: [4, 0, 1] })).toThrow();
});

test('round limit can settle overtime by one or preserve a shared lead', () => {
  const start = {
    ...lightCyclesStart(2, 2),
    overtime: true,
    round: 15,
    roundWinner: 'draw',
    scores: [7, 7],
  } as const;
  for (const seat of ['white', 'none']) {
    const result = win(start, seat);
    expect(result.result).toEqual({
      winner: seat === 'white' ? 'white' : 'draw',
      reason: 'round limit',
    });
    expect(lightCyclesPositionCodec(2).encode(result)).toContain('L2O');
  }
});
