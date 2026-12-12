import { expect, test } from 'bun:test';
import { sokobanGameClient } from '@libs/sokoban-client-ts/sokoban-game-client';
import { SokobanPlayerView as SokobanPlayer } from '@libs/sokoban-client-ts/sokoban-player';
import { MAXIMUM_BOARD } from '@libs/sokoban-client-ts/sokoban-player.example';
import {
  holdToRepeat,
  largeBoardView,
  moveButtons,
  tapToStep,
} from '@libs/sokoban-client-ts/sokoban-preferences';
import { sokobanSettings } from '@libs/sokoban-client-ts/sokoban-settings';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import {
  KvProvider,
  type KvProviderProps,
} from '@pkgs/kv-root-client-ts/solid';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

const CORRIDOR = JSON.stringify({ format: 1, rows: ['#@$ .'] });
type Kv = KvProviderProps['value'];
type Key = Parameters<Kv['get']>[0];
type Record = Parameters<Kv['put']>[1];
type Saved = ReadonlyArray<
  readonly [{ readonly storageKey: Key }, boolean | string]
>;

function savedKv(saved: Saved = []): Kv {
  const value = asKeyword('ui.prefs/value');
  const records = new Map<Key, Record>(
    saved.map(([preference, kept]) => [
      preference.storageKey,
      { [value]: kept },
    ])
  );
  const kv: Kv = {
    get: (key) => Promise.resolve(records.get(key) ?? null),
    put: (key, record) => {
      records.set(key, record);
      return Promise.resolve();
    },
    zap: (key) => {
      records.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  return kv;
}

async function player(saved: Saved = [], definition = CORRIDOR) {
  const time = createHarnessClock();
  const rules = sokobanPuzzleContent.rules;
  const start = rules.initial(definition);
  if (!start.accepted) throw new Error('board refused');
  const [state, setState] = createSignal(start.state);
  const actions: string[] = [];
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <KvProvider value={savedKv(saved)}>
        <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
          <SokobanPlayer
            onReturnToLibrary={() => undefined}
            definition={definition}
            state={state()}
            disabled={false}
            onAction={(action) => {
              const next = rules.apply(definition, state(), action);
              if (!next.accepted) throw new Error('refused move');
              actions.push(action);
              setState(next.state);
            }}
          />
        </ThemeProvider>
      </KvProvider>
    </ClockProvider>
  ));
  await Promise.resolve();
  await Promise.resolve();
  flush();
  return { view, actions, time, board: view.getByTestId('sokoban-board') };
}

function tapAt(board: HTMLElement, x: number): void {
  board.getBoundingClientRect = () => new DOMRect(0, 0, 500, 100);
  fireEvent.pointerDown(board, { clientX: x, clientY: 50 });
  fireEvent.pointerUp(board, { clientX: x, clientY: 50 });
}

test('the game client is defined with its settings, controls and board, each with its own preferences', () => {
  expect(sokobanGameClient.id).toBe('sokoban');
  expect(sokobanSettings.rows.map((row) => row.key)).toEqual([
    'controls',
    'board',
  ]);
  const named = sokobanSettings.rows.map((row) =>
    row.opens.kind === 'preferences'
      ? row.opens.preferences.map((preference) => preference.name)
      : []
  );
  expect(named).toEqual([
    ['move-buttons', 'hold-to-repeat', 'tap-to-step'],
    ['large-board-view'],
  ]);
});

test('every preference keeps today’s behavior until it is changed', () => {
  expect(moveButtons.default).toBe(true);
  expect(holdToRepeat.default).toBe(true);
  expect(tapToStep.default).toBe(true);
  expect(largeBoardView.default).toBe('whole');
});

test('the move buttons show by default and go when turned off, the keys still steering', async () => {
  const shown = await player();
  expect(shown.view.queryByTestId('sokoban-move')).not.toBeNull();
  shown.view.unmount();
  const hidden = await player([[moveButtons, false]]);
  expect(hidden.view.queryByTestId('sokoban-move')).toBeNull();
  fireEvent.keyDown(hidden.board, { key: 'ArrowRight' });
  expect(hidden.actions).toEqual(['r']);
  hidden.view.unmount();
});

test('holding a move button keeps walking by default and takes one step when turned off', async () => {
  const hold = async (saved: Saved) => {
    const { view, actions, time } = await player(saved);
    fireEvent.pointerDown(view.getByTestId('sokoban-move-right'));
    time.clock.advance(360);
    time.clock.advance(150);
    view.unmount();
    return actions;
  };
  expect((await hold([])).length).toBeGreaterThan(1);
  expect(await hold([[holdToRepeat, false]])).toEqual(['r']);
});

test('a tap beside the worker steps by default and does nothing when turned off', async () => {
  const on = await player();
  tapAt(on.board, 250);
  expect(on.actions).toEqual(['r']);
  on.view.unmount();
  const off = await player([[tapToStep, false]]);
  tapAt(off.board, 250);
  expect(off.actions).toEqual([]);
  fireEvent.keyDown(off.board, { key: 'ArrowRight' });
  expect(off.actions).toEqual(['r']);
  off.view.unmount();
});

test('a large board opens whole by default and close to the worker when chosen', async () => {
  const whole = await player([], MAXIMUM_BOARD);
  expect(whole.board.getAttribute('aria-label')).toBe('Sokoban board');
  whole.view.unmount();
  const closer = await player([[largeBoardView, 'closer']], MAXIMUM_BOARD);
  expect(closer.board.getAttribute('aria-label')).toBe(
    'Sokoban board, close view around the worker'
  );
  fireEvent.click(
    closer.view.getByRole('button', { name: 'Show whole board' })
  );
  expect(closer.board.getAttribute('aria-label')).toBe('Sokoban board');
  closer.view.unmount();
});

test('a board that fits the screen has no close view to start in', async () => {
  const small = await player([[largeBoardView, 'closer']]);
  expect(small.board.getAttribute('aria-label')).toBe('Sokoban board');
  small.view.unmount();
});

test('a move button stops repeating when page visibility changes', async () => {
  const { view, actions, time } = await player();
  const button = view.getByTestId('sokoban-move-right');
  fireEvent.pointerDown(button);
  button.ownerDocument.dispatchEvent(new Event('visibilitychange'));
  time.clock.advance(700);
  flush();
  expect(actions).toEqual(['r']);
  expect(button.getAttribute('data-pressed')).toBe('false');
});
