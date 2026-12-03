import { expect, test } from 'bun:test';
import { NumberlinkPlayer } from '@libs/numberlink-client-ts/numberlink-player';
import {
  FIVE_BY_FIVE,
  SOLUTION,
} from '@libs/numberlink-client-ts/numberlink-player.example';
import { fireEvent } from '@solidjs/testing-library';
import { playerFixture, renderNumberlink } from './numberlink-client-fixture';

// regression: numberlink-provisional-path-looks-saved
test('a path being drawn is marked provisional until it is saved', () => {
  const f = playerFixture();
  try {
    const line = () => f.board.querySelector('polyline[data-path="pair-1"]');
    f.pointer('pointerdown', 0);
    f.pointer('pointermove', 1);
    expect(line()?.getAttribute('data-provisional')).toBe('true');
    expect(
      f.board
        .querySelector('[data-loose-end="pair-1"]')
        ?.getAttribute('data-active')
    ).toBe('true');
    f.pointer('pointerup', 1);
    expect(f.actions).toHaveLength(1);
    expect(line()?.getAttribute('data-provisional')).toBe('false');
  } finally {
    f.view.unmount();
  }
});

// regression: numberlink-player-text-shifts-board
test('drawing, refusing and solving add no text around the board', () => {
  const f = playerFixture();
  const textOutsideCells = () =>
    [...f.view.container.querySelectorAll('*')]
      .filter(
        (node) =>
          node.closest('[data-component="PathGridBoard"]') === null &&
          node.children.length === 0 &&
          (node.textContent ?? '').trim() !== ''
      )
      .map((node) => node.textContent);
  try {
    const resting = textOutsideCells();
    f.pointer('pointerdown', 3);
    f.pointer('pointermove', 0);
    expect(textOutsideCells()).toEqual(resting);
    f.pointer('pointermove', 4);
    expect(textOutsideCells()).toEqual(resting);
    f.pointer('pointerup', 4);
    expect(textOutsideCells()).toEqual(resting);
    expect(f.view.queryByRole('alert')).toBeNull();
    for (const id of [
      'numberlink-drawing-status',
      'numberlink-progress',
      'numberlink-solved',
      'numberlink-drawing-help',
    ])
      expect(f.view.queryByTestId(id)).toBeNull();
  } finally {
    f.view.unmount();
  }
});

test('a solved board shows no notice of its own; the shell announces completion', () => {
  const view = renderNumberlink(() => (
    <NumberlinkPlayer
      definition={JSON.stringify(FIVE_BY_FIVE)}
      state={JSON.stringify({ paths: SOLUTION })}
      disabled={false}
      onAction={() => undefined}
    />
  ));
  try {
    expect(view.queryByTestId('numberlink-solved')).toBeNull();
    expect(view.queryByRole('status')).toBeNull();
    expect(view.queryByRole('alert')).toBeNull();
  } finally {
    view.unmount();
  }
});

test('Escape cancels a keyboard or pointer drawing without leaving a trace', () => {
  const f = playerFixture();
  try {
    const first = f.view.getByTestId('numberlink-board-cell-0');
    first.focus();
    fireEvent.click(first, { detail: 0 });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    fireEvent.keyDown(f.view.getByTestId('numberlink-board-cell-1'), {
      key: 'Escape',
    });
    expect(f.actions).toEqual([]);
    expect(f.board.querySelector('[data-provisional="true"]')).toBeNull();
    f.pointer('pointerdown', 0);
    f.pointer('pointermove', 1);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    f.pointer('pointerup', 1);
    expect(f.actions).toEqual([]);
    expect(f.board.querySelector('[data-path]')).toBeNull();
  } finally {
    f.view.unmount();
  }
});
