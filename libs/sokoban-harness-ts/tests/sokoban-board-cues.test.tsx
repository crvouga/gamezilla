import { expect, test } from 'bun:test';
import { SokobanPlayBoard } from '@libs/sokoban-client-ts/sokoban-play-board';
import { TWO_CRATES } from '@libs/sokoban-client-ts/sokoban-player.example';
import { decodeSokobanBoard } from '@libs/sokoban-shared-ts/sokoban-definition';
import { initialSokobanPosition } from '@libs/sokoban-shared-ts/sokoban-position';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import {
  type UiCue,
  UiCueProvider,
} from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';

function warehouse(listen: boolean) {
  const level = decodeSokobanBoard(TWO_CRATES);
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
  function pointer(type: string, id: number, x: number, time = 0) {
    const event = new PointerEvent(type, {
      pointerId: id,
      clientX: x,
      clientY: 175,
      button: 0,
      bubbles: true,
    });
    Object.defineProperty(event, 'timeStamp', { value: time });
    fireEvent(surface, event);
  }
  return { surface, pointer, moves, heard };
}

test('a swipe that steps the worker is a committed move the game cues, so the board is silent', () => {
  const { pointer, moves, heard } = warehouse(true);
  pointer('pointerdown', 1, 30);
  pointer('pointerup', 1, 90);
  expect(moves).toEqual(['right']);
  expect(heard).toEqual([]);
});

test('holding to magnify and holding again to fit each tick once', () => {
  const { surface, pointer, heard } = warehouse(true);
  pointer('pointerdown', 1, 125, 10);
  pointer('pointerup', 1, 125, 610);
  expect(surface.dataset['magnified']).toBe('true');
  expect(heard).toEqual(['tick']);
  pointer('pointerdown', 1, 120, 800);
  pointer('pointerup', 1, 120, 1400);
  expect(surface.dataset['magnified']).toBe('false');
  expect(heard).toEqual(['tick', 'tick']);
});

test('pinching, panning and the zoom keys move the view without a sound', () => {
  const { surface, pointer, heard } = warehouse(true);
  pointer('pointerdown', 1, 125);
  pointer('pointermove', 1, 155);
  pointer('pointerdown', 2, 220);
  pointer('pointermove', 2, 285);
  pointer('pointerup', 2, 285);
  pointer('pointerup', 1, 155);
  fireEvent.keyDown(surface, { key: '+' });
  fireEvent.keyDown(surface, { key: '0' });
  expect(heard).toEqual([]);
});

test('without a sound theme the hold still magnifies and the swipe still steps', () => {
  const { surface, pointer, moves, heard } = warehouse(false);
  pointer('pointerdown', 1, 125, 10);
  pointer('pointerup', 1, 125, 610);
  expect(surface.dataset['magnified']).toBe('true');
  fireEvent.keyDown(surface, { key: '0' });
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
