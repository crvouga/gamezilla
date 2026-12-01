import { expect, test } from 'bun:test';
import { SokobanPlayerView as SokobanPlayer } from '@libs/sokoban-client-ts/sokoban-player';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';

const CORRIDOR = JSON.stringify({ format: 1, rows: ['#@$ .'] });

test('the board carries no instruction paragraph, on a phone or anywhere', () => {
  const start = sokobanPuzzleContent.rules.initial(CORRIDOR);
  if (!start.accepted) throw new Error('corridor refused');
  const time = createHarnessClock();
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SokobanPlayer
          onReturnToLibrary={() => {
            throw new Error('Unexpected navigation');
          }}
          definition={CORRIDOR}
          state={start.state}
          disabled={false}
          onAction={() => undefined}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  try {
    const board = view.getByTestId('sokoban-board');
    expect(board.getAttribute('aria-describedby')).toBeNull();
    expect(view.container.textContent).not.toMatch(
      /Swipe, tap|arrow keys, W A S D/
    );
  } finally {
    view.unmount();
  }
});
