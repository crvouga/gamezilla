import { describe, expect, test } from 'bun:test';
import {
  encodeQuoridor,
  type QuoridorMode,
  replayQuoridor,
} from '@libs/quoridor-shared-ts/quoridor';
import { quoridorCues } from '@libs/quoridor-shared-ts/quoridor-cues';
import type {
  GameCueMover,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

const BLOCKED_HILL_LINE = [
  'e2',
  'a4',
  'e8',
  'i6',
  'e1',
  'b4',
  'e7',
  'i5',
  'e2',
  'c4',
  'f7',
  'i6',
  'a1h',
  'd4',
  'f6',
  'i5',
  'c7h',
  'd3',
  'f5',
  'a3h',
  'f7h',
  'e3',
  'f4',
  'c5h',
  'a7v',
  'd2v',
  'e4',
  'g3h',
  'g1h',
  'e2v',
  'd1h',
  'a5v',
] as const;

function position(mode: QuoridorMode, actions: readonly string[]): string {
  return encodeQuoridor(replayQuoridor(mode, actions));
}

function cuesOf(
  mode: QuoridorMode,
  before: readonly string[],
  action: string,
  mover: GameCueMover = 'viewer'
): readonly TableCue[] {
  return quoridorCues({
    before: position(mode, before),
    after: position(mode, [...before, action]),
    action,
    mover,
  });
}

describe('quoridor cues', () => {
  for (const mover of MOVERS) {
    test(`a pawn step moves for the ${mover}`, () => {
      expect(cuesOf('classic', [], 'e2', mover)).toEqual(['move']);
    });

    test(`a wall is placed for the ${mover}`, () => {
      expect(cuesOf('classic', ['e2'], 'd8h', mover)).toEqual(['wall-placed']);
    });
  }

  test('a pawn hop over the other pawn moves', () => {
    const line = ['e2', 'e8', 'e3', 'e7', 'e4', 'e6', 'e5'];
    expect(cuesOf('classic', line, 'e4')).toEqual(['move']);
  });

  test('a vertical wall is placed', () => {
    expect(cuesOf('classic', [], 'e4v')).toEqual(['wall-placed']);
  });

  test('the step that reaches the goal moves', () => {
    const line = [
      'e2',
      'd9',
      'e3',
      'd8',
      'e4',
      'd7',
      'e5',
      'd6',
      'e6',
      'd5',
      'e7',
      'd4',
      'e8',
      'd3',
    ];
    expect(cuesOf('classic', line, 'e9')).toEqual(['move']);
  });

  test('a forced pass makes no cue', () => {
    expect(cuesOf('hill', BLOCKED_HILL_LINE, 'pass')).toEqual([]);
  });

  test('a position that did not change makes no cue', () => {
    const same = position('classic', ['e2']);
    expect(
      quoridorCues({
        before: same,
        after: same,
        action: null,
        mover: 'viewer',
      })
    ).toEqual([]);
  });

  test('a position with no position before it makes no cue', () => {
    expect(
      quoridorCues({
        before: null,
        after: position('classic', ['e2']),
        action: null,
        mover: 'watcher',
      })
    ).toEqual([]);
  });
});

test('a practice round cues only the submitted action, and undo clears the selection', () => {
  const before = position('classic', []);
  const after = position('classic', ['d4h', 'e8']);
  expect(
    quoridorCues({ before, after, action: 'd4h', mover: 'viewer' })
  ).toEqual(['wall-placed']);
  expect(
    quoridorCues({ before, after, action: null, mover: 'watcher' })
  ).toEqual([]);
  expect(
    quoridorCues({
      before: after,
      after: before,
      action: 'undo',
      mover: 'viewer',
    })
  ).toEqual(['deselect']);
});
