import { afterEach, expect, test } from 'bun:test';
import { PuzzleGameLog } from '@libs/game-puzzle-client-ts/puzzle-game-log';
import type { PuzzleGameLogEntry } from '@libs/game-puzzle-shared-ts/stats';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { TestViewportProvider } from '@pkgs/ui-root-client-ts/test-viewport';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup } from '@solidjs/testing-library';

afterEach(cleanup);

const none = (): void => undefined;

const STILL = {
  clock: { now: () => Date.parse('2023-11-14T22:00:00.000Z') },
  timers: {
    setTimeout: () => 0,
    clearTimeout: none,
    setInterval: () => 0,
    clearInterval: none,
  },
};

function plays(count: number): readonly PuzzleGameLogEntry[] {
  return Array.from({ length: count }, (_, index) => ({
    puzzleId: `chess:${String(index)}`,
    puzzleRating: 1400 + (index % 200),
    outcome: index % 3 === 0 ? 'failed' : 'solved',
    ratingBefore: 1500,
    ratingAfter: 1508,
    delta: 8,
    rated: true,
    at: new Date(Date.UTC(2023, 10, 14) - index * 60_000).toISOString(),
  }));
}

test('a log of thousands of plays draws only the rows near the viewport', () => {
  const { container } = renderWithI18n(() => (
    <ClockProvider clock={STILL.clock} timers={STILL.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <TestViewportProvider value={{ width: 390, height: 844 }}>
          <PuzzleGameLog entries={plays(5_000)} onSelectEntry={none} />
        </TestViewportProvider>
      </ThemeProvider>
    </ClockProvider>
  ));

  const rows = container.querySelectorAll('[role="listitem"]');
  expect(rows.length).toBeGreaterThan(5);
  expect(rows.length).toBeLessThan(30);
  expect(container.querySelectorAll('*').length).toBeLessThan(1_500);
});
