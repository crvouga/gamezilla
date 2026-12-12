import { expect, test } from 'bun:test';
import { SokobanPlayBoard } from '@libs/sokoban-client-ts/sokoban-play-board';
import {
  MAXIMUM_BOARD,
  TWO_CRATES,
} from '@libs/sokoban-client-ts/sokoban-player.example';
import { decodeSokobanBoard } from '@libs/sokoban-shared-ts/sokoban-definition';
import { initialSokobanPosition } from '@libs/sokoban-shared-ts/sokoban-position';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import {
  type UiCue,
  UiCueProvider,
} from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';

function warehouse(listen: boolean, definition = TWO_CRATES) {
  const level = decodeSokobanBoard(definition);
  if (!level.valid) throw new Error('Invalid two-crate level');
  const start = initialSokobanPosition(level.value);
  if (!start.valid) throw new Error('Invalid starting position');
  const moves: (string | number)[] = [];
  const heard: UiCue[] = [];
  const board = () => (
    <SokobanPlayBoard
      board={level.value}
      position={start.value}
      onDirection={(direction) => moves.push(direction)}
      onTile={(index) => moves.push(index)}
    />
  );
  const view = renderWithI18n(() =>
    listen ? (
      <UiCueProvider value={(cue) => heard.push(cue)}>{board()}</UiCueProvider>
    ) : (
      board()
    )
  );
  const surface = view.getByTestId('sokoban-board');
  surface.getBoundingClientRect = () => new DOMRect(0, 0, 350, 300);
  function pointer(type: string, id: number, x: number) {
    const event = new PointerEvent(type, {
      pointerId: id,
      clientX: x,
      clientY: 175,
      button: 0,
      bubbles: true,
    });
    fireEvent(surface, event);
  }
  return { surface, pointer, moves, heard, view };
}

test('a swipe that steps the worker is a committed move the game cues, so the board is silent', () => {
  const { pointer, moves, heard } = warehouse(true);
  pointer('pointerdown', 1, 30);
  pointer('pointerup', 1, 90);
  expect(moves).toEqual(['right']);
  expect(heard).toEqual([]);
});

test('swipe preview clears on reversal, cancellation, pinch and release', () => {
  const { pointer, surface, moves } = warehouse(false);
  pointer('pointerdown', 1, 50);
  pointer('pointermove', 1, 90);
  expect(surface.dataset['swipe']).toBe('right');
  pointer('pointermove', 1, 51);
  expect(surface.dataset['swipe']).toBeUndefined();
  pointer('pointermove', 1, 10);
  expect(surface.dataset['swipe']).toBe('left');
  pointer('pointercancel', 1, 10);
  expect(surface.dataset['swipe']).toBeUndefined();
  pointer('pointerdown', 2, 50);
  pointer('pointermove', 2, 90);
  pointer('pointerdown', 3, 150);
  expect(surface.dataset['swipe']).toBeUndefined();
  pointer('pointerup', 3, 150);
  pointer('pointerup', 2, 90);
  expect(moves).toEqual([]);
  pointer('pointerdown', 4, 50);
  pointer('pointermove', 4, 90);
  pointer('pointerup', 4, 90);
  expect(surface.dataset['swipe']).toBeUndefined();
  expect(moves).toEqual(['right']);
});

test('the close view cues the worker toggle once per change without cueing a push target', () => {
  const { view, moves, heard } = warehouse(true, MAXIMUM_BOARD);
  fireEvent.click(view.getByRole('button', { name: 'Look closer' }));
  expect(heard).toEqual(['tick']);
  fireEvent.click(view.getByRole('button', { name: 'Show whole board' }));
  expect(moves).toEqual([]);
  fireEvent.click(view.getByRole('button', { name: /Push C2/ }));
  expect(moves).toEqual([22]);
  expect(heard).toEqual(['tick', 'tick']);
});
