import { expect, test } from 'bun:test';
import { timeLeftInWait } from '@libs/game-matchmaking-harness-ts/matched-game-wait';
import { FIRST_MOVE_MS } from '@libs/game-matchmaking-shared-ts/multiplayer-clock';
import { isHostLimit } from '@pkgs/gherkin-shared-ts/registry';

// Verify Nightly 46201114509, browser partition 65, chess: the game's
// first-move wait began at this server time, and opening both people's
// screens on the live stack had already taken 13 321 ms of it.
const STARTED_AT = 1_795_908_187_519;
const OPENED_AT = STARTED_AT + 13_321;

// regression: opponent-search-wait-counted-from-screen-open
test('a 40-second search wait includes the second already spent opening it', () => {
  const left = timeLeftInWait({
    startedAt: 0,
    ms: 40_000,
    now: 1_000,
    virtualTime: false,
  });
  expect(left).toBe(39_000);
  expect(1_000 + left).toBe(40_000);
});

// regression: matched-game-wait-counted-from-screen-open
test('a first move 25 seconds into the game lands inside the 30-second wait', () => {
  const left = timeLeftInWait({
    startedAt: STARTED_AT,
    ms: 25_000,
    now: OPENED_AT,
    virtualTime: false,
  });
  expect(left).toBe(11_679);
  expect(OPENED_AT + left).toBeLessThan(STARTED_AT + FIRST_MOVE_MS);
});

// regression: matched-game-wait-counted-from-screen-open
test('a wall-clock host already past the wait stops at a host limit', () => {
  let refusal: unknown;
  try {
    timeLeftInWait({
      startedAt: STARTED_AT,
      ms: 10_000,
      now: OPENED_AT,
      virtualTime: false,
    });
  } catch (error) {
    refusal = error;
  }
  expect(isHostLimit(refusal)).toBe(true);
});

test('virtual time already past the wait is a harness defect', () => {
  const attempt = () =>
    timeLeftInWait({
      startedAt: STARTED_AT,
      ms: 10_000,
      now: OPENED_AT,
      virtualTime: true,
    });
  expect(attempt).toThrow("The matched game's wait is already 3321 ms past");
});
