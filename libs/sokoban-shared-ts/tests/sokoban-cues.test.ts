import { describe, expect, test } from 'bun:test';
import { sokobanCues } from '@libs/sokoban-shared-ts/sokoban-cues';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import type {
  GameCueMover,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { rowsText } from './sokoban-fixtures';

const { rules } = sokobanPuzzleContent;

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

const LANE = rowsText('########', '# @$ . #', '########');
const SQUARE = rowsText('#####', '#@$.#', '#.$ #', '#####');

function stateAfter(definition: string, actions: readonly string[]): string {
  const initial = rules.initial(definition);
  if (!initial.accepted) throw new Error('the fixture board is refused');
  return actions.reduce((state, action) => {
    const next = rules.apply(definition, state, action);
    if (!next.accepted)
      throw new Error(`the fixture move ${action} is refused`);
    return next.state;
  }, initial.state);
}

function cuesOf(
  definition: string,
  played: readonly string[],
  action: string,
  mover: GameCueMover = 'viewer'
): readonly TableCue[] {
  return sokobanCues({
    before: stateAfter(definition, played),
    after: stateAfter(definition, [...played, action]),
    action,
    mover,
    definition,
  });
}

describe('sokoban cues', () => {
  for (const mover of MOVERS) {
    test(`a step without a crate moves for the ${mover}`, () => {
      expect(cuesOf(LANE, [], 'l', mover)).toEqual(['move']);
    });

    test(`a crate pushed along the floor is a push for the ${mover}`, () => {
      expect(cuesOf(LANE, [], 'r', mover)).toEqual(['push']);
    });

    test(`a crate pushed onto a goal comes home for the ${mover}`, () => {
      expect(cuesOf(LANE, ['r'], 'r', mover)).toEqual(['crate-home']);
    });
  }

  test('a crate pushed off a goal is only a push', () => {
    expect(cuesOf(LANE, ['r', 'r'], 'r')).toEqual(['push']);
  });

  test('a crate pushed from one goal to another is only a push', () => {
    const lane = rowsText('#######', '#@$..$#', '#######');
    expect(cuesOf(lane, [], 'r')).toEqual(['crate-home']);
    expect(cuesOf(lane, ['r'], 'r')).toEqual(['push']);
  });

  test('walking onto a goal with no crate is only a move', () => {
    expect(cuesOf(SQUARE, [], 'd')).toEqual(['move']);
  });

  test('a position that did not change makes no cue', () => {
    const same = stateAfter(LANE, ['l']);
    expect(
      sokobanCues({
        before: same,
        after: same,
        action: 'u',
        mover: 'viewer',
        definition: LANE,
      })
    ).toEqual([]);
  });

  test('a position with no position before it makes no cue', () => {
    expect(
      sokobanCues({
        before: null,
        after: stateAfter(LANE, ['l']),
        action: null,
        mover: 'watcher',
        definition: LANE,
      })
    ).toEqual([]);
  });

  test('a transition without its puzzle makes no cue', () => {
    expect(
      sokobanCues({
        before: stateAfter(LANE, []),
        after: stateAfter(LANE, ['l']),
        action: 'l',
        mover: 'viewer',
      })
    ).toEqual([]);
  });
});
