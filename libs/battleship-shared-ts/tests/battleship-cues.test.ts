import { describe, expect, test } from 'bun:test';
import { battleshipCues } from '@libs/battleship-shared-ts/battleship-cues';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import type {
  GameCueMover,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

const SALVO = ['a1:hit', 'j1:miss', 'b1:hit', 'j2:miss', 'c1:hit', 'j3:miss'];
const SINKING = [...SALVO, 'd1:hit', 'j4:miss', 'e1:sunk:carrier'];

const position = (actions: readonly string[]) =>
  encodeBattleshipPosition(actions);

function after(actions: readonly string[], mover: GameCueMover) {
  return battleshipCues({
    before: position(actions.slice(0, -1)),
    after: position(actions),
    action: actions.at(-1) ?? null,
    mover,
  });
}

const SHOTS: readonly {
  readonly name: string;
  readonly actions: readonly string[];
  readonly cues: readonly TableCue[];
}[] = [
  {
    name: 'a first shot that hits',
    actions: ['a1:hit'],
    cues: ['shot-fired', 'hit'],
  },
  {
    name: 'a reply that misses',
    actions: SALVO.slice(0, 2),
    cues: ['shot-fired', 'miss'],
  },
  {
    name: 'a shot that finishes a ship',
    actions: SINKING,
    cues: ['shot-fired', 'sunk'],
  },
];

describe('battleship cues', () => {
  for (const mover of MOVERS)
    for (const { name, actions, cues } of SHOTS)
      test(`${name} is heard by the ${mover}`, () => {
        expect(after(actions, mover)).toEqual(cues);
      });

  test('a position that did not change makes no cue', () => {
    const same = position(SALVO);
    expect(
      battleshipCues({
        before: same,
        after: same,
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });

  test('a first position makes no cue', () => {
    expect(
      battleshipCues({
        before: null,
        after: position(['a1:hit']),
        action: null,
        mover: 'watcher',
      })
    ).toEqual([]);
  });
});
