import { expect, test } from 'bun:test';
import {
  WordTileBoard,
  type WordTileBoardCell,
} from '@pkgs/game-board-ui-client-ts/word-tile-board';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { renderUi as render } from './render';

// regression: word-tiles-enlarged-coordinate-retention
test('keyboard placement retains focus on the chosen coordinate', () => {
  const [placed, setPlaced] = createSignal('');
  const cells = (): WordTileBoardCell[] => {
    const selected = placed();
    return Array.from({ length: 225 }, (_, index) => {
      const id = `${String.fromCharCode(97 + (index % 15))}${Math.floor(index / 15) + 1}`;
      return {
        id,
        label: id,
        letter: selected === id ? 'A' : '',
        points: selected === id ? 1 : null,
        state: selected === id ? 'tentative' : 'empty',
        square: index === 112 ? 'start' : null,
        enabled: true,
      };
    });
  };
  const view = render(() => (
    <WordTileBoard
      label="Placement board"
      testId="placement"
      columnLabels={'abcdefghijklmno'.split('')}
      rowLabels={Array.from({ length: 15 }, (_, i) => String(i + 1))}
      cells={cells()}
      squareText={() => '★'}
      onActivate={setPlaced}
    />
  ));
  const center = view.getByTestId('placement-cell-h8');
  center.focus();
  fireEvent.keyDown(center, { key: 'ArrowRight' });
  const target = view.getByTestId('placement-cell-i8');
  expect(document.activeElement).toBe(target);
  fireEvent.click(target);
  expect(document.activeElement).toBe(target);
  expect(target.getAttribute('data-state')).toBe('tentative');
  fireEvent.keyDown(target, { key: 'End', ctrlKey: true });
  const corner = view.getByTestId('placement-cell-o15');
  expect(document.activeElement).toBe(corner);
  expect(view.getByTestId('placement-cell-i8').getAttribute('data-state')).toBe(
    'tentative'
  );
  fireEvent.keyDown(corner, { key: 'Home', ctrlKey: true });
  expect(document.activeElement).toBe(view.getByTestId('placement-cell-a1'));
  expect(center.textContent).toBe('★');
});
