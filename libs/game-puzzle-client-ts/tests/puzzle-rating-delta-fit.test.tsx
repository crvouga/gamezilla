import { afterEach, expect, test } from 'bun:test';
import { PuzzleRatingDelta } from '@libs/game-puzzle-client-ts/puzzle-rating-delta';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';

afterEach(cleanup);

// regression: result-rating-row-pushes-puzzle-pill-off-screen
test('a repeat attempt keeps its rating line shrinkable so the puzzle rating beside it stays on screen', () => {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 757 }}>
      <PuzzleRatingDelta
        ratingBefore={1560}
        ratingAfter={1560}
        delta={0}
        displayRating={1560}
        rated={false}
        provisional={false}
        failed
      />
    </ThemeProvider>
  ));
  const delta = screen.getByTestId('chess-puzzle-summary-delta');
  expect(delta.textContent).toBe('Unrated · already played');
  expect(delta.className).toContain('truncate');
  expect(delta.parentElement?.className).toContain('shrink');
});
