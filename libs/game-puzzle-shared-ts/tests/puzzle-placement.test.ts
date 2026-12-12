import { describe, expect, test } from 'bun:test';
import type { PuzzlePlacementArgs } from '@libs/game-puzzle-shared-ts/pick-state';
import { decidePuzzlePlacement } from '@libs/game-puzzle-shared-ts/pick-state';

function args(over: Partial<PuzzlePlacementArgs>): PuzzlePlacementArgs {
  return {
    active: 'p1',
    seed: 1,
    nextId: 'p2',
    room: 'p1',
    nextLoading: false,
    placedSeed: 1,
    canPick: true,
    ...over,
  };
}

describe('placing a linked puzzle', () => {
  test('a linked puzzle replaces the one on the board as a new start', () => {
    expect(decidePuzzlePlacement(args({ linked: 'linked1', seed: 2 }))).toEqual(
      { kind: 'place', puzzleId: 'linked1', armStart: true }
    );
  });

  test('the linked puzzle already on the board stays as it is', () => {
    expect(decidePuzzlePlacement(args({ linked: 'p1', active: 'p1' }))).toEqual(
      { kind: 'none' }
    );
  });

  test('a watcher never places a linked puzzle', () => {
    expect(
      decidePuzzlePlacement(args({ linked: 'linked1', canPick: false }))
    ).toEqual({ kind: 'none' });
  });
});

describe('starting puzzles from setup', () => {
  test('nothing is placed on an empty board until a start is asked for', () => {
    expect(
      decidePuzzlePlacement(
        args({ active: null, seed: 0, placedSeed: 0, room: null })
      )
    ).toEqual({ kind: 'none' });
  });

  test('an unfinished room puzzle is resumed', () => {
    expect(
      decidePuzzlePlacement(
        args({
          active: null,
          seed: 0,
          placedSeed: 0,
          room: 'live',
          nextId: 'fresh',
        })
      )
    ).toEqual({ kind: 'place', puzzleId: 'live', armStart: false });
  });

  test('a start places the next puzzle once the room is clear', () => {
    expect(
      decidePuzzlePlacement(
        args({
          active: null,
          seed: 1,
          placedSeed: 0,
          room: null,
          nextId: 'fresh',
        })
      )
    ).toEqual({ kind: 'place', puzzleId: 'fresh', armStart: true });
  });

  test('a start waits for a pick still loading after a settings change', () => {
    expect(
      decidePuzzlePlacement(
        args({
          active: null,
          seed: 1,
          placedSeed: 0,
          room: null,
          nextId: 'stale',
          nextLoading: true,
        })
      )
    ).toEqual({ kind: 'none' });
  });
});
