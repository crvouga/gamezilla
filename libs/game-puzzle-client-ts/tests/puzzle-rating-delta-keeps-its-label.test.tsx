import { afterEach, expect, test } from 'bun:test';
import { PuzzleRatingDelta } from '@libs/game-puzzle-client-ts/puzzle-rating-delta';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';

afterEach(cleanup);

// regression: puzzle-rating-wraps-inside-one-line-info-row
test('the rating caption sits in a box that does not shrink, so it never wraps inside the one-line info row', () => {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 757 }}>
      <PuzzleRatingDelta
        ratingBefore={1500}
        ratingAfter={1516}
        delta={16}
        displayRating={1516}
        rated
        provisional={false}
        failed={false}
      />
    </ThemeProvider>
  ));
  const caption = screen.getByText('Your rating');
  expect(caption.parentElement?.className).not.toContain('shrink');
});
