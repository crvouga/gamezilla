import { afterEach, expect, test } from 'bun:test';
import type { PuzzleStageScreenViewProps } from '@libs/game-puzzle-client-ts/puzzle-play-screen-model';
import { PuzzleResultAnnouncement } from '@libs/game-puzzle-client-ts/puzzle-result-announcement';
import type { PuzzleCompletion } from '@libs/game-puzzle-shared-ts/completion';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup, screen } from '@solidjs/testing-library';
import { filledCommands, mountPlay, region } from './puzzle-play-view-fixture';

afterEach(cleanup);

const COMPLETION: PuzzleCompletion = {
  outcome: 'failed',
  ratingBefore: 1500,
  ratingAfter: 1501,
  delta: 1,
  streak: 0,
  puzzleRating: 1702,
  rated: true,
};

const SOLVED_AFTER_A_WRONG_MOVE: Partial<PuzzleStageScreenViewProps> = {
  stage: 'finished',
  statusKind: 'solved',
  status: 'solved',
  ratingChange: 1,
  result: {
    completion: COMPLETION,
    displayRating: 1501,
    provisional: true,
    puzzleRating: 1702,
    themes: ['mate'],
  },
};

const hidden = (node: Element): boolean =>
  node.closest('[data-component="VisuallyHidden"]') !== null;

// regression: puzzle-failed-summary-contradicts-itself
test('result: a line finished after a wrong move says failed, and the coach says why over the board', () => {
  mountPlay('result', SOLVED_AFTER_A_WRONG_MOVE);
  expect(screen.getByTestId('chess-puzzle-status-label').textContent).toBe(
    'Failed'
  );
  const why = screen.getByText(/This one counts as failed/);
  expect(hidden(why)).toBe(false);
  expect(region('PuzzleHeader').contains(why)).toBe(true);
  // regression: puzzle-failed-caption-shifts-board
  const summary = screen.getByText(/already counts as failed/);
  expect(hidden(summary)).toBe(true);
  expect(summary.textContent).toContain('half credit');
});

// regression: puzzle-failed-summary-contradicts-itself
test('result: a failed attempt that raised the rating is not painted as a success', () => {
  mountPlay('result', SOLVED_AFTER_A_WRONG_MOVE);
  const change = screen.getByTestId('chess-puzzle-summary-delta');
  expect(change.textContent).toBe('+1');
  expect(change.className).not.toContain('text-success');
  expect(region('PuzzleHeader').textContent).not.toContain('Solved');
  expect(filledCommands()).toEqual(['Retry']);
});

test('result: a clean solve that raised the rating keeps the success paint', () => {
  mountPlay('result', {
    ...SOLVED_AFTER_A_WRONG_MOVE,
    result: {
      ...present(
        SOLVED_AFTER_A_WRONG_MOVE.result,
        'SOLVED_AFTER_A_WRONG_MOVE.result'
      ),
      completion: { ...COMPLETION, outcome: 'solved' },
    },
  });
  expect(screen.getByTestId('chess-puzzle-summary-delta').className).toContain(
    'text-success'
  );
  expect(screen.queryByText(/already counts as failed/)).toBeNull();
});

// regression: puzzle-failed-summary-contradicts-itself
test('a listener hears that a line finished after a wrong move counts as failed', () => {
  renderWithI18n(() => (
    <PuzzleResultAnnouncement
      attempt={{ status: () => 'solved', completion: () => COMPLETION }}
    />
  ));
  expect(screen.getByTestId('puzzle-result-announcement').textContent).toBe(
    'Puzzle solved. The attempt already counts as failed. Your puzzle rating went up by 1, to 1501.'
  );
});
