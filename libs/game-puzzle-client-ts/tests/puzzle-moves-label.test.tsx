import { afterEach, expect, test } from 'bun:test';
import { PuzzleMoveHistory } from '@libs/game-puzzle-client-ts/puzzle-move-history';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { mountPlay, VIEW } from './puzzle-play-view-fixture';

afterEach(cleanup);

test('revealing a solution keeps a single selectable move list on a phone', () => {
  const sought: number[] = [];
  mountPlay(
    {
      status: 'revealed',
      line: {
        ...VIEW.line,
        awaiting: false,
        onSeek: (index) => sought.push(index),
      },
    },
    320
  );
  fireEvent.click(screen.getByTestId('chess-puzzle-move-ply-0'));
  expect(sought).toEqual([1]);
  expect(screen.getAllByTestId('chess-puzzle-move-history')).toHaveLength(1);
});

const PLIES = [
  { plyIndex: 1, solveIdxAfter: 2, label: 'Nxe5', before: 'w' },
  { plyIndex: 2, solveIdxAfter: 3, label: 'Bxd1', before: 'b' },
];

// regression: puzzle-moves-label-wraps
test('the move list is named on its own row, over moves that wrap rather than clip', () => {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <PuzzleMoveHistory
          plies={PLIES}
          selectedSolveIdx={3}
          interactive
          onSeek={() => undefined}
          nav={{
            canGoBack: true,
            canGoForward: false,
            onNavigate: () => undefined,
          }}
          writing={{
            notation: () => 'san',
            format: (label) => label,
            moveNumber: () => null,
          }}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  const label = screen.getByTestId('chess-puzzle-moves-label');
  expect(label.className).toContain('whitespace-nowrap');
  const column = screen.getByTestId('chess-puzzle-moves');
  expect(column.getAttribute('data-component')).toBe('StackVertical');
  expect(label.parentElement?.parentElement).toBe(column);
  expect(column.firstElementChild?.contains(label)).toBe(true);
  const strip = screen.getByTestId('chess-puzzle-move-history');
  expect(strip.contains(label)).toBe(false);
  expect(strip.getAttribute('data-overflow')).toBe('wrap');
  expect(strip.querySelector('[data-component="ScrollView"]')).toBeNull();
  expect(strip.contains(screen.getByTestId('chess-puzzle-move-nav-back'))).toBe(
    false
  );
  expect(
    label.parentElement?.contains(
      screen.getByTestId('chess-puzzle-move-nav-back')
    )
  ).toBe(true);
});

// regression: move-nav-styles-differ
test("the puzzle's steps are quiet at the latest move and plated while reviewing", () => {
  const plated = (canGoForward: boolean): boolean => {
    const time = createHarnessClock();
    renderWithI18n(() => (
      <ClockProvider clock={time.clock} timers={time.timers}>
        <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
          <PuzzleMoveHistory
            plies={PLIES}
            selectedSolveIdx={canGoForward ? 2 : 3}
            interactive
            onSeek={() => undefined}
            nav={{ canGoBack: true, canGoForward, onNavigate: () => undefined }}
            writing={{
              notation: () => 'san',
              format: (label) => label,
              moveNumber: () => null,
            }}
          />
        </ThemeProvider>
      </ClockProvider>
    ));
    const shown = !screen
      .getByTestId('chess-puzzle-move-nav-back')
      .innerHTML.includes('background-color: transparent');
    cleanup();
    return shown;
  };
  expect(plated(false)).toBe(false);
  expect(plated(true)).toBe(true);
});

function mountLine(awaiting: boolean): void {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 1440, height: 900 }}>
        <PuzzleMoveHistory
          plies={PLIES.slice(0, 1)}
          selectedSolveIdx={2}
          interactive
          awaiting={awaiting}
          onSeek={() => undefined}
          nav={{
            canGoBack: true,
            canGoForward: false,
            onNavigate: () => undefined,
          }}
          writing={{
            notation: () => 'san',
            format: (label) => label,
            moveNumber: () => null,
          }}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
}

// regression: puzzle-move-list-lone-chip
test("while the solver is to move, a 'Your move' slot follows the last move", () => {
  mountLine(true);
  const strip = screen.getByTestId('chess-puzzle-move-history');
  const slot = screen.getByTestId('chess-puzzle-move-slot');
  expect(strip.contains(slot)).toBe(true);
  expect(slot.textContent).toBe('Your move');
  expect(slot.getAttribute('data-component')).toBe('MoveStripSlot');
  const ply = screen.getByTestId('chess-puzzle-move-ply-1');
  expect(
    (ply.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  ).toBe(true);
});

test('reviewing or finished, no slot follows the moves', () => {
  mountLine(false);
  expect(screen.queryByTestId('chess-puzzle-move-slot')).toBeNull();
});
