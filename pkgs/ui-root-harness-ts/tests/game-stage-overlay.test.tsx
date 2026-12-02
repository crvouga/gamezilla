import { describe, expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import GameStageOverlayExample from '@pkgs/game-board-ui-client-ts/disc-drop-board/game-stage-overlay.example';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { GameResultOverlay } from '@pkgs/game-ui-client-ts/game-stage-overlay';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { createSignal, Show } from 'solid-js';
import { renderUi } from './render';

// regression: result-example-without-args
test('the standalone result example opens with a win', () => {
  const view = renderUi(() => <GameStageOverlayExample />);
  expect(view.getByRole('heading', { name: 'You won' })).toBeVisible();
});

const CSS = readFileSync(
  join(
    import.meta.dir,
    '../../game-ui-client-ts/src/game-stage-overlay/game-stage-overlay.module.css'
  ),
  'utf8'
);

function resultCard(onDismiss: () => void, onRematch: () => void) {
  const { clock, timers } = createHarnessClock();
  return render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <GameResultOverlay
          live
          tone="won"
          eyebrow="Victory"
          title="You win"
          caption="Four in a row."
          dismissLabel="Show the board"
          onDismiss={onDismiss}
          actions={
            <button type="button" onClick={onRematch}>
              Rematch
            </button>
          }
          dataSet={{ testid: 'result' }}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
}

function tabStops(root: HTMLElement): string[] {
  return [...root.querySelectorAll<HTMLElement>('button, a[href]')]
    .filter((node) => node.tabIndex >= 0)
    .map((node) => node.getAttribute('aria-label') ?? node.textContent);
}

describe('GameResultOverlay', () => {
  test('the result is one live announcement under a real heading', () => {
    const view = resultCard(
      () => undefined,
      () => undefined
    );
    const card = view.getByTestId('result');
    const status = card.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.getAttribute('aria-atomic')).toBe('true');
    expect(status?.textContent).toBe('VictoryYou winFour in a row.');
    expect(view.getByRole('heading', { level: 2 }).textContent).toBe('You win');
  });

  test('the keyboard reaches the named close control, then the commands; never the dimmed board', () => {
    const view = resultCard(
      () => undefined,
      () => undefined
    );
    expect(tabStops(view.getByTestId('result'))).toEqual([
      'Show the board',
      'Rematch',
    ]);
    const scrim = view.getByTestId('result').querySelector('button');
    expect(scrim?.getAttribute('aria-hidden')).toBe('true');
    expect(scrim?.tabIndex).toBe(-1);
  });

  test('the close control and a press on the dimmed board both dismiss; a command does not', () => {
    const onDismiss = mock(() => undefined);
    const onRematch = mock(() => undefined);
    const view = resultCard(onDismiss, onRematch);
    view.getByRole('button', { name: 'Show the board' }).click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    view.getByTestId('result').querySelector('button')?.click();
    expect(onDismiss).toHaveBeenCalledTimes(2);
    view.getByRole('button', { name: 'Rematch' }).click();
    expect(onRematch).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});

describe('stage overlay motion', () => {
  test('motion is entrance only, and only for people who have not asked for less', () => {
    const outside = CSS.split(
      '@media (prefers-reduced-motion: no-preference)'
    )[0];
    expect(outside).not.toContain('animation:');
    expect(CSS).not.toContain('infinite');
  });

  test('a win celebrates with sparks a listener never hears', () => {
    const view = resultCard(
      () => undefined,
      () => undefined
    );
    const result = view.getByTestId('result');
    const sparks = result.querySelectorAll(
      '[aria-hidden="true"]:not([data-component="Confetti"]) > span'
    );
    expect(sparks.length).toBe(8);
    const confetti = result.querySelector('[data-component="Confetti"]');
    expect(confetti?.getAttribute('aria-hidden')).toBe('true');
    const status = view.getByTestId('result').querySelector('[role="status"]');
    expect(status?.textContent).toBe('VictoryYou winFour in a row.');
  });

  test('the celebration moves only by transform and opacity', () => {
    const keyframes = CSS.split('@keyframes result-spark')[1]?.split(
      '@media'
    )[0];
    const properties = [...(keyframes ?? '').matchAll(/([a-z-]+):/g)].map(
      (match) => match[1]
    );
    expect(new Set(properties)).toEqual(new Set(['opacity', 'transform']));
  });
});

describe('the board under a result overlay', () => {
  // regression: result-overlay-leaves-board-reachable
  test('takes no press and no focus while the card is shown, and gets both back when it goes', async () => {
    const [open, setOpen] = createSignal(true);
    const view = renderUi(() => (
      <GameBoardStage
        overlay={
          <Show when={open()}>
            <GameResultOverlay
              tone="won"
              title="You won"
              dismissLabel="Show the board"
              onDismiss={() => setOpen(false)}
            />
          </Show>
        }
      >
        <button type="button" data-testid="cell">
          a1
        </button>
      </GameBoardStage>
    ));
    expect(view.getByTestId('cell').closest('[inert]')).not.toBeNull();
    view.getByRole('button', { name: 'Show the board' }).click();
    await Promise.resolve();
    expect(view.getByTestId('cell').closest('[inert]')).toBeNull();
  });
});
