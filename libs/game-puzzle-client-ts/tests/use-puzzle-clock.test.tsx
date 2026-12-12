import { afterEach, expect, test } from 'bun:test';
import { usePuzzleClock } from '@libs/game-puzzle-client-ts/use-puzzle-clock';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { cleanup } from '@solidjs/testing-library';
import { createRenderEffect, flush } from 'solid-js';

afterEach(cleanup);

const STARTED_AT_MS = 1_000;

test('publishes the elapsed time once per visible second, not once per tick', () => {
  const harness = createHarnessClock({ startMs: STARTED_AT_MS });
  const seen: (number | null)[] = [];
  renderWithI18n(() => (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      {(() => {
        const clock = usePuzzleClock({
          status: () => 'solving',
          startedAtMs: () => STARTED_AT_MS,
          endedAtMs: () => null,
        });
        createRenderEffect(clock.elapsedMs, (elapsed) => {
          seen.push(elapsed);
        });
        return null;
      })()}
    </ClockProvider>
  ));
  flush();
  for (let tick = 0; tick < 12; tick += 1) {
    harness.clock.advance(250);
    flush();
  }
  expect(seen).toEqual([0, 1_000, 2_000, 3_000]);
});
