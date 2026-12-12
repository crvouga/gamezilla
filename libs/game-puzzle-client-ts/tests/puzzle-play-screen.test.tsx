import { afterEach, expect, test } from 'bun:test';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import {
  filledCommands,
  mountPlay,
  region,
  SOLVED,
  shownIds,
  VIEW,
} from './puzzle-play-view-fixture';

afterEach(cleanup);

// regression: chess-puzzle-reveal-headline-failed
test('once the solution is shown it says so, never Failed, and keeps retry and next', () => {
  mountPlay({
    statusKind: 'failed',
    status: 'revealed',
    hintStage: 'solution',
  });
  expect(screen.getByTestId('chess-puzzle-status-label').textContent).toBe(
    'Solution shown'
  );
  expect(screen.queryByText('Failed')).toBeNull();
  expect(screen.queryByTestId('chess-puzzle-action-retry')).not.toBeNull();
  expect(filledCommands()).toEqual(['Next puzzle']);
});

// regression: puzzle-desktop-resize-clears-selection
test('a desktop puzzle retains its board when the column is measured again', () => {
  mountPlay({}, 1280);
  const board = screen.getByTestId('board');
  const frame = board.parentElement;
  if (!frame) throw new Error('Missing puzzle board frame');
  frame.getBoundingClientRect = () => new DOMRect(0, 0, 462, 462);
  frame.dispatchEvent(new Event('ui-testing:element-layout'));
  flush();
  expect(screen.getByTestId('board') === board).toBe(true);
});

// regression: puzzle-earlier-position-cue
test('a board on an earlier move says so over the board and offers the way back', () => {
  const asked: string[] = [];
  mountPlay({
    canGoForward: true,
    line: {
      ...VIEW.line,
      nav: {
        canGoBack: true,
        canGoForward: true,
        onNavigate: (intent) => asked.push(intent),
      },
    },
  });
  const cue = screen.getByText('The board shows an earlier move.');
  expect(region('PuzzleHeader').contains(cue)).toBe(true);
  const resume = screen.getByRole('button', {
    name: 'Back to the latest move',
  });
  expect(region('PuzzleActions').contains(resume)).toBe(true);
  fireEvent.click(resume);
  expect(asked).toEqual(['end']);
});

// regression: puzzle-phone-board-pushed-down
test('no feed settings sit over the board, on a phone as on a desktop', () => {
  for (const width of [390, 1440]) {
    mountPlay({}, width);
    expect(
      shownIds().filter((id) => id.startsWith('chess-puzzle-feed-'))
    ).toEqual([]);
    expect(
      region('PuzzleHeader').contains(
        screen.getByTestId('chess-puzzle-status-row')
      )
    ).toBe(true);
    cleanup();
  }
});

// regression: puzzle-result-facts-scrollbar
test('a long list of themes wraps under the puzzle rating', () => {
  mountPlay({
    ...SOLVED,
    result: {
      ...VIEW.result,
      puzzleRating: 1702,
      themes: ['mate', 'mate', 'mate', 'mate', 'mate', 'mate', 'mate', 'mate'],
    },
  });
  const themes = screen.getByTestId('chess-puzzle-feed-puzzle-themes');
  expect(themes.parentElement?.className).toContain('flex-wrap');
});
