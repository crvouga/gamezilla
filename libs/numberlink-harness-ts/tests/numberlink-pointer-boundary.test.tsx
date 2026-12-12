import { expect, test } from 'bun:test';
import { NumberlinkPlayer } from '@libs/numberlink-client-ts/numberlink-player';
import {
  FIVE_BY_FIVE,
  PATH_1,
} from '@libs/numberlink-client-ts/numberlink-player.example';
import { decodeNumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-definition';
import { decodeNumberlinkState } from '@libs/numberlink-shared-ts/numberlink-state';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { fireEvent } from '@solidjs/testing-library';
import { isNumberlinkAction } from '../src/numberlink-fixtures';
import { playerFixture, renderNumberlink } from './numberlink-client-fixture';

function savedPairIds(definition: string, state: string): string[] {
  const board = decodeNumberlinkDefinition(definition);
  if (!board.valid) throw new Error('The test definition cannot be read');
  const saved = decodeNumberlinkState(board.value, state);
  if (!saved.valid) throw new Error('The saved state cannot be read');
  return saved.value.paths.map((path) => path.pairId);
}

// regression: numberlink-stationary-tap-erases-path
test('a stationary endpoint tap clears its whole path, never leaving a stub', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    f.pointer('pointerdown', 2);
    f.pointer('pointerup', 2);
    expect(f.actions.map((action) => JSON.parse(action))).toEqual([
      expect.anything(),
      { pairId: 'pair-1', cells: [] },
    ]);
    expect(savedPairIds(f.definition, f.state())).toEqual([]);
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 0);
    expect(f.actions).toHaveLength(2);
  } finally {
    f.view.unmount();
  }
});

test('a stationary tap inside a path cuts it back to that cell', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    f.pointer('pointerdown', 1);
    f.pointer('pointerup', 1);
    expect(JSON.parse(f.actions[1] ?? 'null')).toEqual({
      pairId: 'pair-1',
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    });
  } finally {
    f.view.unmount();
  }
});

test('releasing beyond the matching endpoint cancels the stroke', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    for (const cell of [1, 2, 5]) f.pointer('pointermove', cell);
    f.pointer('pointerup', 5);
    expect(f.actions).toEqual([]);
    expect(savedPairIds(f.definition, f.state())).toEqual([]);
  } finally {
    f.view.unmount();
  }
});

// regression: numberlink-overshoot-cuts-connection
test('overshooting a reached endpoint and wandering back keeps the connection', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    for (const cell of [1, 2, 5, 4, 1]) f.pointer('pointermove', cell);
    f.pointer('pointerup', 1);
    expect(JSON.parse(f.actions[0] ?? 'null')).toEqual({
      pairId: 'pair-1',
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
    });
  } finally {
    f.view.unmount();
  }
});

test('returning to the reached endpoint after an overshoot can still retract it', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    for (const cell of [1, 2, 5, 2, 1]) f.pointer('pointermove', cell);
    f.pointer('pointerup', 1);
    expect(JSON.parse(f.actions[0] ?? 'null')).toEqual({
      pairId: 'pair-1',
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
    });
  } finally {
    f.view.unmount();
  }
});

// regression: numberlink-leaving-board-cancels-trace
test('leaving the board keeps the trace and clamps it to the nearest edge cell', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    f.pointer('pointermove', 1);
    f.pointerAt('pointermove', 900, 40);
    expect(f.actions).toEqual([]);
    f.pointerAt('pointermove', 900, -300);
    f.pointerAt('pointerup', 900, -300);
    expect(f.actions.map((action) => JSON.parse(action))).toEqual([
      {
        pairId: 'pair-1',
        cells: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
      },
    ]);
  } finally {
    f.view.unmount();
  }
});

test('pressing against another pair endpoint flashes that cell and the stroke still saves', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 3);
    f.pointer('pointermove', 0);
    expect(
      f.view
        .getByTestId('numberlink-board-cell-0')
        .getAttribute('data-rejected')
    ).not.toBeNull();
    f.pointer('pointermove', 4);
    f.pointer('pointermove', 5);
    f.pointer('pointerup', 5);
    expect(f.actions).toHaveLength(1);
    expect(f.view.queryByRole('alert')).toBeNull();
  } finally {
    f.view.unmount();
  }
});

test('dragging across a saved pipe previews it retracting and one release cuts it', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    f.pointer('pointerdown', 3);
    f.pointer('pointermove', 4);
    f.pointer('pointermove', 1);
    expect(f.actions).toHaveLength(1);
    expect(
      f.board.querySelector('[data-ghost="pair-1-severed"]')
    ).not.toBeNull();
    expect(f.board.querySelector('[data-path="pair-1"]')).toBeNull();
    f.pointer('pointermove', 4);
    expect(f.board.querySelector('[data-ghost="pair-1-severed"]')).toBeNull();
    expect(f.board.querySelector('[data-path="pair-1"]')).not.toBeNull();
    f.pointer('pointermove', 1);
    f.pointer('pointerup', 1);
    expect(f.actions).toHaveLength(2);
    expect(savedPairIds(f.definition, f.state())).toEqual(['pair-2']);
  } finally {
    f.view.unmount();
  }
});

// regression: numberlink-cut-keeps-start-part
test('cutting the middle of a pipe keeps the part still attached to its start', () => {
  const actions: string[] = [];
  const view = renderNumberlink(() => (
    <NumberlinkPlayer
      definition={JSON.stringify(FIVE_BY_FIVE)}
      state={JSON.stringify({ paths: [PATH_1] })}
      disabled={false}
      onAction={(action) => actions.push(action)}
    />
  ));
  try {
    const board = view.getByRole('group', { name: 'Numberlink board' });
    board.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 250,
      bottom: 250,
      width: 250,
      height: 250,
      toJSON: () => ({}),
    });
    board.setPointerCapture = () => {};
    board.releasePointerCapture = () => {};
    const pointer = (type: string, index: number) =>
      fireEvent(
        board,
        new PointerEvent(type, {
          clientX: (index % 5) * 50 + 25,
          clientY: Math.floor(index / 5) * 50 + 25,
          pointerId: 1,
          button: 0,
          isPrimary: true,
          bubbles: true,
          cancelable: true,
        })
      );
    for (const index of [5, 6, 7, 8])
      pointer(index === 5 ? 'pointerdown' : 'pointermove', index);
    expect(
      board.querySelector('[data-path="pair-1"]')?.getAttribute('points')
    ).toBe('50,50 150,50 250,50 350,50');
    pointer('pointerup', 8);
    const action: unknown = JSON.parse(actions[0] ?? 'null');
    if (!isNumberlinkAction(action))
      throw new Error('The stroke did not emit a Numberlink action');
    expect(action.pairId).toBe('pair-3');
    expect(action.cells).toHaveLength(4);
  } finally {
    view.unmount();
  }
});

// regression: numberlink-pointer-drawing-misses-escape
test('pointer drawing focuses its start so Escape reaches the active board', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 3);
    const start = f.view.getByTestId('numberlink-board-cell-3');
    expect(document.activeElement).toBe(start);
    f.pointer('pointermove', 4);
    fireEvent.keyDown(start, { key: 'Escape' });
    f.pointer('pointerup', 5);
    expect(f.actions).toEqual([]);
  } finally {
    f.view.unmount();
  }
});

test('a second finger abandons the provisional route through both releases', () => {
  const f = playerFixture();
  const finger = (type: string, id: number, x: number, y: number) =>
    fireEvent(
      f.board,
      new PointerEvent(type, {
        pointerId: id,
        isPrimary: id === 1,
        pointerType: 'touch',
        button: 0,
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      })
    );
  try {
    finger('pointerdown', 1, 40, 40);
    finger('pointermove', 1, 120, 40);
    expect(f.board.querySelector('[data-provisional="true"]')).not.toBeNull();
    finger('pointerdown', 2, 120, 120);
    finger('pointermove', 2, 200, 180);
    finger('pointerup', 2, 200, 180);
    finger('pointermove', 1, 200, 40);
    finger('pointerup', 1, 200, 40);
    expect(f.actions).toEqual([]);
    expect(f.board.querySelector('[data-path]')).toBeNull();
    const first = f.view.getByTestId('numberlink-board-cell-0');
    expect(first.getAttribute('aria-disabled')).toBe('false');
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    expect(f.actions).toHaveLength(1);
  } finally {
    f.view.unmount();
  }
});

test('in-cell drags and coasting back to the start never tap-clear a saved line', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    const saved = f.state();
    for (const x of [60, 120, 250]) {
      f.pointer('pointerdown', 0);
      f.pointerAt('pointermove', x, 40);
      f.pointer('pointerup', 0);
      expect(f.state()).toBe(saved);
    }
    f.pointer('pointerdown', 0);
    f.pointerAt('pointerup', 44, 42);
    expect(f.actions).toHaveLength(2);
    expect(savedPairIds(f.definition, f.state())).toEqual([]);
  } finally {
    f.view.unmount();
  }
});

test('browser shortcuts and wheel events remain available on focused cells', () => {
  const f = playerFixture();
  try {
    const first = f.view.getByTestId('numberlink-board-cell-0');
    first.focus();
    for (const key of ['+', '-', '=', '0']) {
      for (const ctrlKey of [false, true]) {
        expect(
          fireEvent.keyDown(first, { key, ctrlKey, cancelable: true })
        ).toBe(true);
      }
    }
    for (const ctrlKey of [false, true]) {
      const event = new MouseEvent('wheel', {
        ctrlKey,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(first, event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(f.actions).toHaveLength(0);
    expect(document.activeElement).toBe(first);
  } finally {
    f.view.unmount();
  }
});

test('a second contact outside the board and window blur cancel without clearing a saved pipe', () => {
  const f = playerFixture();
  try {
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    f.pointer('pointerdown', 0);
    fireEvent(
      document.body,
      new PointerEvent('pointerdown', {
        pointerId: 2,
        pointerType: 'touch',
        bubbles: true,
      })
    );
    f.pointer('pointerup', 0);
    f.pointer('pointerdown', 2);
    const WindowEvent = eventConstructor(window);
    window.dispatchEvent(new WindowEvent('blur'));
    f.pointer('pointerup', 2);
    expect(f.actions).toHaveLength(1);
    expect(savedPairIds(f.definition, f.state())).toEqual(['pair-1']);
  } finally {
    f.view.unmount();
  }
});
