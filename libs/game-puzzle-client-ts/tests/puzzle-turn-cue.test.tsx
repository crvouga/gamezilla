import { afterEach, expect, test } from 'bun:test';
import { PuzzleMoveHistory } from '@libs/game-puzzle-client-ts/puzzle-move-history';
import { PuzzleStatusHeader } from '@libs/game-puzzle-client-ts/puzzle-status-header';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

afterEach(cleanup);

function mount(ui: () => JSX.Element): void {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      {ui()}
    </ThemeProvider>
  ));
}

// regression: puzzle-board-no-your-move-cue
test("the solver's turn heads the status line in the board's words", () => {
  mount(() => <PuzzleStatusHeader kind="started" solverSide="White" />);
  const pill = screen.getByTestId('chess-puzzle-your-move');
  expect(pill.className).toContain('textBodyBold');
  expect(pill.getAttribute('data-correct')).toBe('false');
  expect(screen.getByTestId('chess-puzzle-status-label').textContent).toBe(
    'White to move'
  );
});

// regression: puzzle-correct-move-neutral-pill
test('after a right move the turn says so in the success colour', () => {
  mount(() => <PuzzleStatusHeader kind="started" solverSide="White" correct />);
  const pill = screen.getByTestId('chess-puzzle-your-move');
  expect(pill.className).toContain('text-success');
  expect(pill.getAttribute('data-correct')).toBe('true');
  expect(screen.getByTestId('chess-puzzle-status-label').textContent).toBe(
    'Correct · White to move'
  );
});

test('a solve is said in the success colour and a miss in the destructive one', () => {
  const tone = (kind: 'solved' | 'failed', solvedLate = false): string => {
    mount(() => <PuzzleStatusHeader kind={kind} solvedLate={solvedLate} />);
    const words = screen.getByTestId('chess-puzzle-status-label').className;
    cleanup();
    return words;
  };
  expect(tone('solved')).toContain('text-success');
  expect(tone('failed')).toContain('text-destructive');
  expect(tone('solved', true)).toContain('text-destructive');
});

test('any other status keeps its plain words', () => {
  mount(() => <PuzzleStatusHeader kind="solved" solverSide="White" />);
  expect(screen.queryByTestId('chess-puzzle-your-move')).toBeNull();
  expect(screen.getByTestId('chess-puzzle-status-label').textContent).toBe(
    'Solved'
  );
});

// regression: puzzle-move-chip-unlabelled
test('the move list is named', () => {
  mount(() => (
    <PuzzleMoveHistory
      plies={[]}
      selectedSolveIdx={0}
      interactive
      onSeek={() => undefined}
      nav={{
        canGoBack: false,
        canGoForward: false,
        onNavigate: () => undefined,
      }}
      writing={{
        notation: () => 'san',
        format: (label) => label,
        moveNumber: () => null,
      }}
    />
  ));
  expect(screen.getByTestId('chess-puzzle-moves-label').textContent).toBe(
    'Moves'
  );
});
