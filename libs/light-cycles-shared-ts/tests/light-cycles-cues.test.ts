import { describe, expect, test } from 'bun:test';
import { lightCyclesCues } from '@libs/light-cycles-shared-ts/light-cycles-cues';
import { retireLightCyclesRider } from '@libs/light-cycles-shared-ts/light-cycles-retire';
import type {
  GameCueMover,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import {
  bothIntoWalls,
  codec,
  countdown,
  firstPairWhere,
  intoWall,
  nextRound,
  pairAt,
  running,
  type StatePair,
  stateAt,
  straight,
  turning,
} from './light-cycles-cue-states';

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

function cuesBetween(
  [before, after]: StatePair,
  mover: GameCueMover = 'viewer'
): readonly TableCue[] {
  return lightCyclesCues({
    before: codec.encode(before),
    after: codec.encode(after),
    action: null,
    mover,
  });
}

const TRANSITIONS: readonly {
  readonly name: string;
  readonly between: StatePair;
  readonly cues: readonly TableCue[];
}[] = [
  { name: 'a rider turning', between: pairAt(turning, 3), cues: ['steer'] },
  {
    name: 'two riders crashing into the walls together',
    between: firstPairWhere(bothIntoWalls, (s) => s.crashes.length > 0),
    cues: ['crash'],
  },
  {
    name: 'a rider crashing into the wall while the other wins the round',
    between: firstPairWhere(intoWall, (s) => s.crashes.length > 0),
    cues: ['crash', 'point'],
  },
  {
    name: 'the round starting after its countdown',
    between: pairAt(countdown, -1),
    cues: ['serve'],
  },
];

const SILENCES: readonly {
  readonly name: string;
  readonly between: StatePair;
}[] = [
  { name: 'a turn that is only queued', between: pairAt(turning, 1) },
  {
    name: 'riders moving straight on',
    between: [stateAt(straight, 0), stateAt(straight, 3)],
  },
  {
    name: 'a countdown ticking',
    between: [stateAt(countdown, 0), stateAt(countdown, 10)],
  },
  {
    name: 'a rider retiring from the round',
    between: [running, retireLightCyclesRider(running, 'white')],
  },
  {
    name: 'a new round with new spawns',
    between: firstPairWhere(nextRound, (s) => s.round === 2),
  },
  { name: 'a position that did not change', between: [running, running] },
];

describe('light cycles cues', () => {
  for (const mover of MOVERS)
    for (const { name, between, cues } of TRANSITIONS)
      test(`${name} is heard by the ${mover}`, () => {
        expect(cuesBetween(between, mover)).toEqual(cues);
      });

  for (const { name, between } of SILENCES)
    test(`${name} makes no cue`, () => {
      expect(cuesBetween(between)).toEqual([]);
    });

  test('a first position makes no cue', () => {
    expect(
      lightCyclesCues({
        before: null,
        after: codec.encode(running),
        action: null,
        mover: 'watcher',
      })
    ).toEqual([]);
  });

  test('a position that is not a light cycles arena makes no cue', () => {
    expect(
      lightCyclesCues({
        before: 'c4:1:',
        after: 'c4:1:3',
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });
});
