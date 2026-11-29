import { expect, test } from 'bun:test';
import { matchedClockObservation } from '@libs/game-matchmaking-harness-ts/matched-clock-observation';

const game = {
  turn: 'bob',
  white_id: 'alice',
  black_id: 'bob',
  outcome: 'ongoing',
  revision: 3,
  time_control: '2+1',
  white_ms: 10_863,
  black_ms: 120_000,
  clock_at_ms: 0,
  paused_at_ms: null,
  setup_ready: null,
} satisfies Parameters<typeof matchedClockObservation>[0]['game'];

// regression: matched-clock-observer-confuses-driver-time
test('the stated 11/120 clocks and the live 11/115 display are both checked', () => {
  const sample = matchedClockObservation({
    game,
    referenceAt: 0,
    expected: [11, 120],
    shown: [11, 115],
    readAt: [5_444, 5_451],
  });
  expect(sample.reference).toEqual([11, 120]);
  expect(sample.current).toEqual([11, 115]);
  expect(sample.matches).toBe(true);
});

test('a frozen display is refused after the running clock loses five seconds', () => {
  expect(
    matchedClockObservation({
      game,
      referenceAt: 0,
      expected: [11, 120],
      shown: [11, 120],
      readAt: [5_444, 5_451],
    }).matches
  ).toBe(false);
});

test('a wrong initial clock is refused even when its live display agrees', () => {
  expect(
    matchedClockObservation({
      game: { ...game, black_ms: 119_000 },
      referenceAt: 0,
      expected: [11, 120],
      shown: [11, 114],
      readAt: [5_444, 5_451],
    }).matches
  ).toBe(false);
});
