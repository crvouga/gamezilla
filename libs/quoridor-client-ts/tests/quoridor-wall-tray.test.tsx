import { expect, test } from 'bun:test';
import { QuoridorBoard } from '@libs/quoridor-client-ts/quoridor-board';
import {
  encodeQuoridor,
  newQuoridor,
  playQuoridor,
} from '@libs/quoridor-shared-ts/quoridor';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';

function mount() {
  const { clock, timers } = createHarnessClock();
  const [game, setGame] = createSignal(newQuoridor('classic'));
  const play = (action: string) => {
    const next = playQuoridor(game(), action);
    if (!next) throw new Error('Board submitted illegal move ' + action);
    setGame(next);
  };
  const view = renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider>
        <QuoridorBoard
          position={encodeQuoridor(game())}
          interactive
          testId="tray"
          orientation="white"
          sound={false}
          syncKey={0}
          setup={null}
          hand={null}
          commitment={null}
          committed={[]}
          onAction={play}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  const square = (id: string) => view.getByTestId('tray-action-' + id);
  square('a9').getBoundingClientRect = () => new DOMRect(0, 0, 40, 40);
  square('i1').getBoundingClientRect = () => new DOMRect(320, 320, 40, 40);
  const contact = (x: number, y: number) => ({
    pointerId: 7,
    button: 0,
    clientX: x,
    clientY: y,
  });
  const board = view.getByTestId('tray');
  return { view, game, square, board, contact };
}

// regression: quoridor-walls-dragged-from-a-box
test('the groove itself carries the wall without a tray, even when a slide changes orientation', () => {
  const { board, contact, square, game, view } = mount();
  expect(view.queryByTestId('tray-wall-tray')).toBeNull();
  fireEvent.pointerDown(board, contact(148, 200));
  expect(square('d4').dataset['previewEdgeTop']).toBe('true');
  fireEvent.pointerMove(board, contact(160, 212));
  expect(square('d4').dataset['previewEdgeRight']).toBe('true');
  expect(game().actions).toEqual([]);
  fireEvent.pointerUp(board, contact(160, 212));
  expect(game().actions).toEqual(['d4v']);
  expect(view.queryByTestId('tray-wall-commit')).toBeNull();
  view.unmount();
});

test('releasing on a square or outside the grid cancels a gap gesture', () => {
  const { board, contact, game, view } = mount();
  for (const end of [contact(140, 220), contact(-40, 200)]) {
    fireEvent.pointerDown(board, contact(148, 200));
    fireEvent.pointerUp(board, end);
    expect(game().actions).toEqual([]);
    expect(view.container.querySelector('[data-preview-wall]')).toBeNull();
  }
  view.unmount();
});

test('a second contact cancels the proposal and neither finger submits', () => {
  const { board, contact, game, view } = mount();
  const a = contact(148, 200);
  const b = { ...contact(210, 80), pointerId: 8 };
  fireEvent.pointerDown(board, a);
  fireEvent.pointerDown(board, b);
  fireEvent.pointerUp(board, a);
  fireEvent.pointerUp(board, b);
  expect(game().actions).toEqual([]);
  expect(view.container.querySelector('[data-preview-wall]')).toBeNull();
  view.unmount();
});

test('Escape, capture loss and a wheel gesture each abandon a held wall', () => {
  const { board, contact, game, view } = mount();
  const gap = contact(148, 200);
  for (const cancel of [
    () => fireEvent.keyDown(board, { key: 'Escape' }),
    () => fireEvent.lostPointerCapture(board, gap),
    () => fireEvent.wheel(board, { deltaY: -100 }),
  ]) {
    fireEvent.pointerDown(board, gap);
    cancel();
    fireEvent.pointerUp(board, gap);
    expect(game().actions).toEqual([]);
  }
  view.unmount();
});
