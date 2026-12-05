import { afterEach, expect, test } from 'bun:test';
import { PuzzleActionBar } from '@libs/game-puzzle-client-ts/puzzle-action-bar';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';

afterEach(cleanup);

// regression: puzzle-action-row-clips-the-hint-label
test('the row of puzzle commands wraps instead of squeezing a label past its button', () => {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 757 }}>
      <PuzzleActionBar
        status="solving"
        hintStage="none"
        canGoForward={false}
        onHint={() => undefined}
        onSolution={() => undefined}
        onRetry={() => undefined}
        onSkip={() => undefined}
        onNext={() => undefined}
      />
    </ThemeProvider>
  ));
  expect(screen.getByTestId('chess-puzzle-action-row').className).toContain(
    'flex-wrap'
  );
  expect(screen.getByTestId('chess-puzzle-action-hint').className).toContain(
    'flex-auto'
  );
  expect(
    screen.getByTestId('chess-puzzle-action-hint').className
  ).not.toContain('flex-1');
});
