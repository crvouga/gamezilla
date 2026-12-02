import { describe, expect, test } from 'bun:test';
import { connectFourCues } from '@libs/connect-four-shared-ts/connect-four-cues';
import type { GameCueMover } from '@pkgs/turn-game-shared-ts/game-cue';

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

describe('connect four cues', () => {
  const transitions = [
    { name: 'the first disc', before: 'c4:1:', after: 'c4:1:3', action: '3' },
    {
      name: 'a disc on a stack',
      before: 'c4:1:30',
      after: 'c4:1:303',
      action: '3',
    },
    {
      name: 'the disc that connects four',
      before: 'c4:1:010101',
      after: 'c4:1:0101010',
      action: '0',
    },
  ] as const;

  for (const mover of MOVERS)
    for (const { name, before, after, action } of transitions)
      test(`${name} drops and lands for the ${mover}`, () => {
        expect(connectFourCues({ before, after, action, mover })).toEqual([
          'drop',
          'land',
        ]);
      });

  test('a position that did not change makes no cue', () => {
    expect(
      connectFourCues({
        before: 'c4:1:30',
        after: 'c4:1:30',
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });

  test('a position with no position before it makes no cue', () => {
    expect(
      connectFourCues({
        before: null,
        after: 'c4:1:3',
        action: null,
        mover: 'watcher',
      })
    ).toEqual([]);
  });
});
