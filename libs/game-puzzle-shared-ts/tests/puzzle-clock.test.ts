import { describe, expect, test } from 'bun:test';

import {
  formatPuzzleClock,
  isPuzzleClockRunning,
  puzzleElapsedMs,
  puzzleRestingElapsedMs,
  puzzleSpentMs,
  wholeSecondsMs,
} from '@libs/game-puzzle-shared-ts/puzzle-clock';

describe('puzzle clock', () => {
  test('projects a running and frozen elapsed duration', () => {
    expect(
      puzzleElapsedMs({ startedAtMs: null, endedAtMs: null, nowMs: 5 })
    ).toBeNull();
    expect(
      puzzleElapsedMs({ startedAtMs: 1_000, endedAtMs: null, nowMs: 4_250 })
    ).toBe(3_250);
    expect(
      puzzleElapsedMs({ startedAtMs: 1_000, endedAtMs: 3_000, nowMs: 9_000 })
    ).toBe(2_000);
    expect(
      puzzleElapsedMs({ startedAtMs: 4_000, endedAtMs: null, nowMs: 2_000 })
    ).toBe(0);
  });

  test('formats minutes and seconds without resetting after an hour', () => {
    expect(formatPuzzleClock(0)).toBe('0:00');
    expect(formatPuzzleClock(90_000)).toBe('1:30');
    expect(formatPuzzleClock(3_661_000)).toBe('61:01');
  });

  test('keeps only the whole seconds the label can show', () => {
    expect(wholeSecondsMs(0)).toBe(0);
    expect(wholeSecondsMs(999)).toBe(0);
    expect(wholeSecondsMs(3_250)).toBe(3_000);
    expect(wholeSecondsMs(-5)).toBe(0);
    expect(formatPuzzleClock(wholeSecondsMs(3_999))).toBe(
      formatPuzzleClock(3_999)
    );
  });

  test('runs only while solving or waiting after a wrong move', () => {
    expect(isPuzzleClockRunning('solving')).toBe(true);
    expect(isPuzzleClockRunning('wrong')).toBe(true);
    expect(isPuzzleClockRunning('skipped')).toBe(false);
    expect(isPuzzleClockRunning('solved')).toBe(false);
    expect(isPuzzleClockRunning('loading')).toBe(false);
    expect(isPuzzleClockRunning('invalid')).toBe(false);
    expect(isPuzzleClockRunning('idle')).toBe(false);
  });
});

describe('puzzle clock paused while away', () => {
  test('adds the stretch running now to the time already spent', () => {
    expect(puzzleSpentMs({ bankedMs: 0, sinceMs: 1_000 }, 4_250)).toBe(3_250);
    expect(puzzleSpentMs({ bankedMs: 7_000, sinceMs: 1_000 }, 4_250)).toBe(
      10_250
    );
    expect(puzzleSpentMs({ bankedMs: 7_000, sinceMs: 5_000 }, 4_000)).toBe(
      7_000
    );
  });

  test('a resting clock shows the time spent, never time away', () => {
    expect(
      puzzleRestingElapsedMs({
        spentMs: 4_000,
        startedAtMs: 1_000,
        endedAtMs: 600_000,
      })
    ).toBe(4_000);
    expect(
      puzzleRestingElapsedMs({
        spentMs: undefined,
        startedAtMs: 1_000,
        endedAtMs: 3_000,
      })
    ).toBe(2_000);
    expect(
      puzzleRestingElapsedMs({
        spentMs: undefined,
        startedAtMs: 1_000,
        endedAtMs: null,
      })
    ).toBe(0);
    expect(
      puzzleRestingElapsedMs({
        spentMs: 4_000,
        startedAtMs: null,
        endedAtMs: null,
      })
    ).toBeNull();
  });
});
