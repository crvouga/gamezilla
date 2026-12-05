import { afterEach, expect, test } from 'bun:test';
import { GameCommandBar } from '@pkgs/game-ui-client-ts/game-command-bar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CheckIcon, RotateCcwIcon } from '@pkgs/ui-root-client-ts/icons';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, render, screen } from '@solidjs/testing-library';

afterEach(cleanup);

test('renders nothing when primary, row, and footer are absent', () => {
  const { container } = render(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <GameCommandBar />
    </ThemeProvider>
  ));
  expect(
    container.querySelector('[data-component="GameCommandBar"]')
  ).toBeNull();
});

test('places promoted primary action above secondary row and footer', () => {
  const { container } = render(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <GameCommandBar
        aria-label="Game controls"
        primary={
          <Button
            title="Next puzzle"
            icon={CheckIcon}
            variant="solid"
            intent="primary"
          />
        }
        footer={<span data-testid="command-footer">Shortcut: Space</span>}
      >
        <Button title="Restart" icon={RotateCcwIcon} variant="outline" />
      </GameCommandBar>
    </ThemeProvider>
  ));
  const bar = container.querySelector('[data-component="GameCommandBar"]');
  if (bar === null) throw new Error('Expected GameCommandBar');
  const parts = Array.from(bar.children).map((node) =>
    node.getAttribute('data-command-part')
  );
  expect(parts).toEqual(['primary', 'row', 'footer']);
  expect(screen.getByRole('button', { name: 'Next puzzle' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Restart' })).toBeTruthy();
  expect(screen.getByTestId('command-footer')).toBeTruthy();
});

test('supports dialog layout mode', () => {
  const { container } = render(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <GameCommandBar
        layout="dialog"
        primary={<Button title="Play again" variant="solid" intent="primary" />}
      />
    </ThemeProvider>
  ));
  const bar = container.querySelector('[data-component="GameCommandBar"]');
  expect(bar?.getAttribute('data-layout')).toBe('dialog');
});
