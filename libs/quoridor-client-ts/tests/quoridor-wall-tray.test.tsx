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
  const carry = (orientation: 'h' | 'v', x: number, y: number) => {
    const piece = view.getByTestId('tray-wall-piece-' + orientation);
    fireEvent.pointerDown(piece, contact(500, 500));
    fireEvent.pointerMove(piece, contact(x, y));
    return () => fireEvent.pointerUp(piece, contact(x, y));
  };
  return { view, square, game, carry };
}

// regression: quoridor-walls-dragged-from-a-box
test('a wall carried out of the box snaps into the groove it is held over', () => {
  const { view, square, game, carry } = mount();
  expect(view.getByTestId('tray-wall-tray').textContent).toContain('10');
  const drop = carry('h', 162, 198);
  expect(square('d4').dataset['previewEdgeTop']).toBe('true');
  drop();
  expect(game().actions).toEqual([]);
  fireEvent.click(view.getByTestId('tray-wall-commit'));
  expect(game().actions).toEqual(['d4h']);
  view.unmount();
});

test('the carried wall keeps its own orientation over any crossing', () => {
  const { view, square, game, carry } = mount();
  const drop = carry('v', 162, 198);
  expect(square('d4').dataset['previewEdgeRight']).toBe('true');
  expect(square('d4').dataset['previewEdgeTop']).toBe('false');
  drop();
  fireEvent.click(view.getByTestId('tray-wall-commit'));
  expect(game().actions).toEqual(['d4v']);
  view.unmount();
});

test('a wall dropped off the board goes back into the box', () => {
  const { view, game, carry } = mount();
  carry('h', 162, 198);
  const piece = view.getByTestId('tray-wall-piece-h');
  fireEvent.pointerMove(piece, { pointerId: 7, clientX: 600, clientY: 40 });
  expect(view.container.querySelector('[data-preview-edge-top="true"]')).toBe(
    null
  );
  fireEvent.pointerUp(piece, { pointerId: 7, clientX: 600, clientY: 40 });
  expect(view.queryByTestId('tray-wall-commit')).toBeNull();
  expect(game().actions).toEqual([]);
  view.unmount();
});

test('pressing a wall in the box picks it up for tapping a groove', () => {
  const { view } = mount();
  const piece = view.getByTestId('tray-wall-piece-v');
  fireEvent.click(piece);
  expect(piece.getAttribute('aria-pressed')).toBe('true');
  expect(view.getByTestId('tray-action-d4v')).toBeDefined();
  fireEvent.click(piece);
  expect(piece.getAttribute('aria-pressed')).toBe('false');
  view.unmount();
});
