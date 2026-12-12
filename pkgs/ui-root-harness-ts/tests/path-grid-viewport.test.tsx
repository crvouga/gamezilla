import { expect, test } from 'bun:test';
import { PathGridBoard } from '@pkgs/game-board-ui-client-ts/path-grid-board';
import { fireEvent } from '@solidjs/testing-library';
import { renderUi as render } from './render';

function mountPathGrid() {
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
  const held = new Set([1]);
  return { view, root, log, held };
}

function stubPointerCapture(root: HTMLElement, held: Set<number>) {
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
}

function fixture() {
  const { view, root, log, held } = mountPathGrid();
  stubPointerCapture(root, held);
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
  return { view, root, log, stroke };
}

// regression: numberlink-board-stuck-zoomed
test('successive strokes still draw when pointer capture is unavailable', () => {
  const f = fixture();
  f.stroke(14, 15, 7);
  f.stroke(11, 10, 8);
  expect(f.root.querySelectorAll('button')).toHaveLength(16);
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
