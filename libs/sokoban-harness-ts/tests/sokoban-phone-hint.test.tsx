import { expect, test } from 'bun:test';
import { SokobanPlayerView as SokobanPlayer } from '@libs/sokoban-client-ts/sokoban-player';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';

const CORRIDOR = JSON.stringify({ format: 1, rows: ['#@$ .'] });

// regression: sokoban-phone-hint-three-lines
test("on a phone the board's hint is one short sentence", () => {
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
    const help = document.getElementById(
      board.getAttribute('aria-describedby') ?? ''
    );
    expect(help?.textContent).toBe('Swipe, tap or use the pad.');
  } finally {
    view.unmount();
  }
});
