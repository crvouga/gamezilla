import { describe, expect, test } from 'bun:test';

import {
  resolvePuzzlePickState,
  shouldDropExhaustedActivePuzzle,
} from '@libs/game-puzzle-shared-ts/pick-state';

describe('resolvePuzzlePickState', () => {
  const base = {
    nextPuzzleId: null,
    loading: false,
    localPuzzleTotal: 40,
    online: true,
    limitReached: false,
  };

  test('ready once a puzzle is picked to start', () => {
    expect(resolvePuzzlePickState({ ...base, nextPuzzleId: 'p2' })).toBe(
      'ready'
    );
  });

  test('a pick from settings still loading is not ready', () => {
    expect(
      resolvePuzzlePickState({ ...base, nextPuzzleId: 'p2', loading: true })
    ).toBe('loading');
  });

  test('loading while a pick is pending', () => {
    expect(resolvePuzzlePickState({ ...base, loading: true })).toBe('loading');
  });

  test('offline only when nothing is local and the device is offline', () => {
    expect(
      resolvePuzzlePickState({ ...base, localPuzzleTotal: 0, online: false })
    ).toBe('offline');
    expect(resolvePuzzlePickState({ ...base, online: false })).toBe('empty');
    expect(
      resolvePuzzlePickState({ ...base, loading: true, online: false })
    ).toBe('loading');
  });

  test('limited outranks offline and empty once the daily allowance is used', () => {
    expect(
      resolvePuzzlePickState({
        ...base,
        localPuzzleTotal: 0,
        online: false,
        limitReached: true,
      })
    ).toBe('limited');
    expect(resolvePuzzlePickState({ ...base, limitReached: true })).toBe(
      'limited'
    );
  });

  test('empty once the pick settled with nothing to place', () => {
    expect(resolvePuzzlePickState(base)).toBe('empty');
  });
});

describe('shouldDropExhaustedActivePuzzle', () => {
  test('drops only when the pick settled empty and the room is cleared', () => {
    expect(
      shouldDropExhaustedActivePuzzle({
        nextPuzzleId: null,
        loading: false,
        roomPuzzleId: null,
      })
    ).toBe(true);
    expect(
      shouldDropExhaustedActivePuzzle({
        nextPuzzleId: null,
        loading: true,
        roomPuzzleId: null,
      })
    ).toBe(false);
    expect(
      shouldDropExhaustedActivePuzzle({
        nextPuzzleId: 'p9',
        loading: false,
        roomPuzzleId: null,
      })
    ).toBe(false);
    expect(
      shouldDropExhaustedActivePuzzle({
        nextPuzzleId: null,
        loading: false,
        roomPuzzleId: 'p1',
      })
    ).toBe(false);
  });
});
