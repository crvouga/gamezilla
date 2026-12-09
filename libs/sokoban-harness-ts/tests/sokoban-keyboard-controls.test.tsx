import { afterEach, expect, test } from 'bun:test';
import { SokobanPlayerView as SokobanPlayer } from '@libs/sokoban-client-ts/sokoban-player';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';

const CORRIDOR = JSON.stringify({ format: 1, rows: ['#@$ .'] });
const originalMatchMedia = window.matchMedia;

function setKeyboardDevice(keyboard: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: keyboard,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  });
});

function mountPlayer(keyboard: boolean) {
  setKeyboardDevice(keyboard);
  const time = createHarnessClock();
  const rules = sokobanPuzzleContent.rules;
  const start = rules.initial(CORRIDOR);
  if (!start.accepted) throw new Error('corridor refused');
  const [state, setState] = createSignal(start.state);
  const actions: string[] = [];
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 1440, height: 844 }}>
        <SokobanPlayer
          onReturnToLibrary={() => undefined}
          definition={CORRIDOR}
          state={state()}
          disabled={false}
          onAction={(action) => {
            const next = rules.apply(CORRIDOR, state(), action);
            if (!next.accepted) throw new Error('refused move');
            actions.push(action);
            setState(next.state);
          }}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  return { view, actions, time };
}

test('keyboard devices colocate W A S D keycaps with each directional button; touch devices hide them', () => {
  const desktop = mountPlayer(true);
  for (const [heading, key] of [
    ['up', 'W'],
    ['left', 'A'],
    ['down', 'S'],
    ['right', 'D'],
  ] as const) {
    const button = desktop.view.getByTestId(`sokoban-move-${heading}`);
    const kbd = button.querySelector('kbd');
    expect(kbd).not.toBeNull();
    expect(kbd?.getAttribute('data-key-hint')).toBe(key);
    expect(kbd?.getAttribute('aria-hidden')).toBe('true');
    expect(button.getAttribute('aria-keyshortcuts')).toContain(key);
  }
  expect(desktop.view.queryByTestId('direction-pad-keys')).toBeNull();
  cleanup();

  const touch = mountPlayer(false);
  for (const heading of ['up', 'left', 'down', 'right'] as const) {
    const button = touch.view.getByTestId(`sokoban-move-${heading}`);
    expect(button.querySelector('kbd')).toBeNull();
  }
});

test('directional keys work without board focus, never double-fire on board focus, and set active state on each pad button', () => {
  const { view, actions, time } = mountPlayer(true);
  const rightButton = view.getByTestId('sokoban-move-right');
  const board = view.getByTestId('sokoban-board');

  board.focus();
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  expect(actions).toEqual(['r']);
  expect(rightButton.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(board, { key: 'ArrowRight' });
  time.clock.advance(200);
  expect(rightButton.getAttribute('data-pressed')).toBe('false');

  board.blur();
  fireEvent.keyDown(document.body, { key: 'd' });
  expect(actions).toEqual(['r', 'r']);
  expect(rightButton.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(document.body, { key: 'd' });
  time.clock.advance(200);
  expect(rightButton.getAttribute('data-pressed')).toBe('false');
});

test('Shift+Arrow, editable fields, and open dialogs do not steer or activate directional buttons', () => {
  const { view, actions } = mountPlayer(true);
  const rightButton = view.getByTestId('sokoban-move-right');

  fireEvent.keyDown(document.body, { key: 'ArrowRight', shiftKey: true });
  expect(actions).toEqual([]);
  expect(rightButton.getAttribute('data-pressed')).toBe('false');

  const input = document.createElement('input');
  document.body.appendChild(input);
  try {
    fireEvent.keyDown(input, { key: 'd' });
    expect(actions).toEqual([]);
    expect(rightButton.getAttribute('data-pressed')).toBe('false');
  } finally {
    input.remove();
  }

  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  document.body.appendChild(dialog);
  try {
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(actions).toEqual([]);
    expect(rightButton.getAttribute('data-pressed')).toBe('false');
  } finally {
    dialog.remove();
  }
});
