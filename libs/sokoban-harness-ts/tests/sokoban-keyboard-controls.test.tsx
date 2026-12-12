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

test('the worker itself is the focus control on desktop and touch', () => {
  for (const keyboard of [true, false]) {
    const { view, actions } = mountPlayer(keyboard);
    const board = view.getByTestId('sokoban-board');
    const robot = view.getByRole('button', { name: 'Look closer' });
    expect(board.contains(robot)).toBe(true);
    fireEvent.click(robot);
    expect(board.dataset['magnified']).toBe('true');
    fireEvent.keyDown(board, { key: 'v' });
    expect(board.dataset['magnified']).toBe('false');
    expect(actions).toEqual([]);
    view.unmount();
  }
});

test('directional keys steer once with and without focus', () => {
  const { view, actions } = mountPlayer(true);
  const board = view.getByTestId('sokoban-board');
  board.focus();
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  fireEvent.keyUp(board, { key: 'ArrowRight' });
  board.blur();
  fireEvent.keyDown(document.body, { key: 'd' });
  expect(actions).toEqual(['r', 'r']);
});

test('Shift+Arrow, editable fields, and open dialogs do not steer or activate directional buttons', () => {
  const { actions } = mountPlayer(true);

  fireEvent.keyDown(document.body, { key: 'ArrowRight', shiftKey: true });
  expect(actions).toEqual([]);

  const input = document.createElement('input');
  document.body.appendChild(input);
  try {
    fireEvent.keyDown(input, { key: 'd' });
    expect(actions).toEqual([]);
  } finally {
    input.remove();
  }

  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  document.body.appendChild(dialog);
  try {
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(actions).toEqual([]);
  } finally {
    dialog.remove();
  }
});
