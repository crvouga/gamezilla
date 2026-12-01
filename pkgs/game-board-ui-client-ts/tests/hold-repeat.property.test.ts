import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  createHoldRepeat,
  HOLD_DELAY_MS,
  HOLD_INTERVAL_MS,
} from '@pkgs/game-board-ui-client-ts/direction-pad';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

function held(heldMs: number, intervalMs = HOLD_INTERVAL_MS): number {
  const time = createHarnessClock();
  let fired = 0;
  const hold = createHoldRepeat({
    timers: time.timers,
    fire: () => {
      fired += 1;
    },
    intervalMs,
  });
  hold.start();
  for (let elapsed = 0; elapsed < heldMs; elapsed += 1) time.clock.advance(1);
  hold.stop();
  time.clock.advance(10 * HOLD_INTERVAL_MS);
  return fired;
}

test('nothing repeats before the hold delay, then one step per interval', () => {
  expect(held(HOLD_DELAY_MS - 1)).toBe(0);
  expect(held(HOLD_DELAY_MS)).toBe(1);
  expect(held(HOLD_DELAY_MS + HOLD_INTERVAL_MS - 1)).toBe(1);
  expect(held(HOLD_DELAY_MS + HOLD_INTERVAL_MS)).toBe(2);
});

test('the steps after a hold equal its length past the delay over the interval', () => {
  assertProperty(
    'held steps follow the hold length',
    fc.property(fc.integer({ min: 0, max: 2000 }), (heldMs) => {
      const expected =
        heldMs < HOLD_DELAY_MS
          ? 0
          : 1 + Math.floor((heldMs - HOLD_DELAY_MS) / HOLD_INTERVAL_MS);
      expect(held(heldMs)).toBe(expected);
    })
  );
});

test('a release stops every step and a new press starts the delay again', () => {
  const time = createHarnessClock();
  let fired = 0;
  const hold = createHoldRepeat({
    timers: time.timers,
    fire: () => {
      fired += 1;
    },
  });
  hold.start();
  time.clock.advance(HOLD_DELAY_MS);
  hold.stop();
  time.clock.advance(5 * HOLD_INTERVAL_MS);
  expect(fired).toBe(1);
  hold.start();
  time.clock.advance(HOLD_DELAY_MS - 1);
  expect(fired).toBe(1);
  time.clock.advance(1);
  expect(fired).toBe(2);
  expect(time.clock.nextDueAt()).not.toBeNull();
  hold.stop();
  expect(time.clock.nextDueAt()).toBeNull();
});
