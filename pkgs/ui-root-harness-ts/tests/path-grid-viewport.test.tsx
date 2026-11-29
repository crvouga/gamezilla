import { expect, test } from 'bun:test';
import { PathGridBoard } from '@pkgs/ui-root-client-ts/path-grid-board';
import { fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { renderUi as render } from './render';

/** The four-by-four board of the walk-through, 80px to a cell, at its place on a phone. */
function fixture() {
  const log: string[] = [];
  const view = render(() => (
    <PathGridBoard
      columns={4}
      rows={4}
      label="Path grid"
      testId="path-grid"
      endpoints={[
        { cell: 0, label: '1', tone: 'red', connected: true },
        { cell: 2, label: '1', tone: 'red', connected: true },
        { cell: 3, label: '2', tone: 'orange', connected: false },
        { cell: 10, label: '2', tone: 'orange', connected: false },
      ]}
      lines={[{ id: 'one', tone: 'red', cells: [0, 1, 2], connected: true }]}
      cellLabel={(index) => `Cell ${index}`}
      onTraceStart={(index) => log.push(`start:${index}`)}
      onTraceMove={(index) => log.push(`move:${index}`)}
      onTraceEnd={() => log.push('end')}
      onTraceCancel={() => log.push('cancel')}
    />
  ));
  const root = view.getByRole('group', { name: 'Path grid' });
  // A browser captures only a pointer it holds: its own mouse (1) and the
  // fingers now down. Any other id is refused, as Chrome refuses it.
  const held = new Set([1]);
  const holds = (id: number) => {
    if (!held.has(id))
      throw new DOMException(
        'No active pointer with the given id is found.',
        'NotFoundError'
      );
  };
  root.setPointerCapture = holds;
  root.releasePointerCapture = holds;
  root.getBoundingClientRect = () => ({
    x: 8,
    y: 176,
    left: 8,
    top: 176,
    right: 328,
    bottom: 496,
    width: 320,
    height: 320,
    toJSON: () => ({}),
  });
  const at = (cell: number) => ({
    x: 8 + ((cell % 4) + 0.5) * 80,
    y: 176 + (Math.floor(cell / 4) + 0.5) * 80,
  });
  const pointer = (
    type: string,
    point: { x: number; y: number },
    pointerId: number
  ) =>
    fireEvent(
      root,
      new PointerEvent(type, {
        clientX: point.x,
        clientY: point.y,
        pointerId,
        button: 0,
        isPrimary: true,
        bubbles: true,
        cancelable: true,
        pointerType: 'touch',
      })
    );
  /** One finger dragged from one cell to another in eight samples. */
  const stroke = (from: number, to: number, pointerId: number) => {
    const [a, b] = [at(from), at(to)];
    pointer('pointerdown', a, pointerId);
    for (let step = 1; step <= 8; step++)
      pointer(
        'pointermove',
        {
          x: a.x + ((b.x - a.x) * step) / 8,
          y: a.y + ((b.y - a.y) * step) / 8,
        },
        pointerId
      );
    pointer('pointerup', b, pointerId);
  };
  const transform = () =>
    root.querySelector<HTMLElement>('[data-plane]')?.style.transform;
  return { view, root, log, held, at, pointer, stroke, transform };
}

/** Two fingers spread apart across the middle of the board. */
function pinchOut(f: ReturnType<typeof fixture>) {
  f.held.add(2);
  f.pointer('pointerdown', f.at(5), 1);
  f.pointer('pointerdown', f.at(6), 2);
  f.pointer('pointermove', f.at(7), 2);
  f.pointer('pointerup', f.at(7), 2);
  f.pointer('pointerup', f.at(5), 1);
  flush();
}

/**
 * A trackpad pinch over the board: a wheel turn with Control held. The test
 * DOM's own wheel event carries neither modifier keys nor a position.
 */
function wheelIn(f: ReturnType<typeof fixture>) {
  const wheel = new MouseEvent('wheel', {
    ctrlKey: true,
    clientX: f.at(5).x,
    clientY: f.at(5).y,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperties(wheel, {
    deltaX: { value: 0 },
    deltaY: { value: -60 },
    deltaMode: { value: 0 },
  });
  fireEvent(f.root, wheel);
  flush();
}

// regression: numberlink-board-stuck-zoomed — a stroke whose pointer the
// browser would not capture (a scripted pointer) was never forgotten: its
// contact stayed on the board at D4, so the next one-finger stroke (D3 to
// C3) was read as a pinch against it and left the plane at
// `translate(-41.4214%, -31.0013%) scale(1.41421)`, column A off-screen.
test('a stroke the browser cannot capture still draws, and leaves no contact for the next stroke to pinch against', () => {
  const f = fixture();
  f.stroke(14, 15, 7);
  f.stroke(11, 10, 8);
  expect(f.transform()).toBe('none');
  expect(f.log).toEqual([
    'start:14',
    'move:15',
    'end',
    'start:11',
    'move:10',
    'end',
  ]);
  f.view.unmount();
});

// regression: numberlink-board-stuck-zoomed — nothing on screen returned a
// magnified board to its fitted view: the only ways back were a second
// pinch, a double tap, or a key the page did not deliver to the board.
test('a magnified board shows Fit board, which returns the whole board and keeps focus on it', () => {
  const f = fixture();
  const fit = () => f.view.queryByRole('button', { name: 'Fit board' });
  expect(fit()).toBeNull();
  pinchOut(f);
  expect(f.transform()).not.toBe('none');
  const control = fit();
  if (control === null) throw new Error('A magnified board offers no way back');
  // Pressing the control is not a stroke on the cell under it.
  f.log.length = 0;
  fireEvent(
    control,
    new PointerEvent('pointerdown', {
      clientX: f.at(15).x,
      clientY: f.at(15).y,
      pointerId: 1,
      button: 0,
      isPrimary: true,
      bubbles: true,
      cancelable: true,
    })
  );
  fireEvent.click(control);
  flush();
  expect(f.log).toEqual([]);
  expect(f.transform()).toBe('none');
  expect(fit()).toBeNull();
  // The cell the first finger landed on.
  expect(document.activeElement?.getAttribute('data-cell')).toBe('5');
  f.view.unmount();
});

// regression: numberlink-board-stuck-zoomed — the advertised 0 key fitted
// the board only while a cell held focus, and zooming with a pinch or the
// wheel left focus wherever it was, so the key did nothing.
test('0 fits a board magnified by the wheel or a pinch, from a cell or from Fit board', () => {
  const f = fixture();
  expect(f.root.contains(document.activeElement)).toBe(false);
  wheelIn(f);
  expect(f.transform()).not.toBe('none');
  const cell = document.activeElement;
  expect(cell?.getAttribute('data-cell')).toBe('0');
  if (cell === null) throw new Error('The magnified board did not take focus');
  fireEvent.keyDown(cell, { key: '0' });
  flush();
  expect(f.transform()).toBe('none');
  pinchOut(f);
  const control = f.view.getByRole('button', { name: 'Fit board' });
  control.focus();
  fireEvent.keyDown(control, { key: '0' });
  flush();
  expect(f.transform()).toBe('none');
  expect(f.root.contains(document.activeElement)).toBe(true);
  f.view.unmount();
});
