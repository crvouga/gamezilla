import { expect, test } from 'bun:test';
import { flush } from 'solid-js';
import { mountBoard } from './board-fixture';

test('review taps, swipes and keyboard navigation never submit a move', () => {
  const events: string[] = [];
  const board = mountBoard({
    interactive: false,
    onBrowse: (dir) => events.push(dir),
  });
  try {
    for (const square of ['a8', 'h1'] as const) {
      board.down({ square });
      board.up({ square });
    }
    board.down({ square: 'g3' });
    board.move({ square: 'd3' });
    board.up({ square: 'd3' });
    board.down({ square: 'c3' });
    board.move({ square: 'f3' });
    board.up({ square: 'f3' });
    board.host.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Home', bubbles: true })
    );
    board.host.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'End', bubbles: true })
    );
    expect(events).toEqual([
      'back',
      'forward',
      'forward',
      'back',
      'start',
      'end',
    ]);
    expect(board.moves).toEqual([]);
  } finally {
    board.unmount();
  }
});

test('swipes start only on unselected empty squares, and cancel cleanly', () => {
  const events: string[] = [];
  const board = mountBoard({ onBrowse: (dir) => events.push(dir) });
  try {
    board.down({ square: 'c4' });
    board.move({ square: 'g4' });
    expect(board.host.dataset['travel']).toBe('back');
    board.host.dispatchEvent(
      new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })
    );
    board.up({ square: 'g4' });
    expect(board.host.dataset['travel']).toBeUndefined();
    board.down({ square: 'd4' });
    board.move({ square: 'd6' });
    board.up({ square: 'd6' });
    flush();
    expect(board.host.getAttribute('aria-label')).toContain('black facing');
    board.host.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'f', bubbles: true })
    );
    flush();
    board.down({ square: 'e2' });
    board.move({ square: 'e4' });
    board.up({ square: 'e4' });
    expect(board.moves).toEqual(['e2e4']);
    expect(events).toEqual([]);
    board.down({ square: 'c4' });
    board.move({ square: 'f4' });
    board.up({ square: 'f4' });
    expect(events).toEqual(['back']);
  } finally {
    board.unmount();
  }
});

test('a pinch takes over a piece drag without seeking or submitting', () => {
  const events: string[] = [];
  const board = mountBoard({ onBrowse: (dir) => events.push(dir) });
  try {
    const first = { pointerType: 'touch', pointerId: 1 } as const;
    const second = { pointerType: 'touch', pointerId: 2 } as const;
    board.down({ ...first, square: 'e2' });
    board.move({ ...first, square: 'e4' });
    board.down({ ...second, square: 'f4' });
    board.move({ ...second, square: 'h4' });
    board.up({ ...first, square: 'e4' });
    board.up({ ...second, square: 'h4' });
    flush();
    expect(board.host.dataset['travel']).toBeUndefined();
    expect(board.moves).toEqual([]);
    expect(events).toEqual([]);
  } finally {
    board.unmount();
  }
});

test('live play leaves wheel and review shortcuts to the browser and ignores empty swipes', () => {
  const board = mountBoard();
  try {
    board.down({ square: 'd4' });
    board.move({ square: 'd6' });
    board.up({ square: 'd6' });
    for (const key of ['f', 'PageUp', 'PageDown', 'Home', 'End', '+']) {
      expect(
        board.host.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        )
      ).toBe(true);
    }
    const wheel = new WheelEvent('wheel', {
      deltaY: -160,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    expect(board.host.dispatchEvent(wheel)).toBe(true);
    flush();
    expect(board.host.getAttribute('aria-label')).toContain('white facing');
    expect(board.moves).toEqual([]);
  } finally {
    board.unmount();
  }
});

test('one flick steps once, however far it travels, and a tap steps once', () => {
  const events: string[] = [];
  const board = mountBoard({
    interactive: false,
    onBrowse: (dir) => events.push(dir),
  });
  try {
    for (const [from, to] of [
      ['h4', 'a4'],
      ['a4', 'h4'],
    ] as const) {
      board.down({ square: from });
      board.move({ square: to });
      board.up({ square: to });
    }
    expect(events).toEqual(['forward', 'back']);
    board.down({ square: 'g5' });
    board.up({ square: 'g5' });
    const tapped = board.host.querySelector('[data-square="g5"]');
    tapped?.dispatchEvent(
      new MouseEvent('click', { detail: 1, bubbles: true })
    );
    expect(events).toEqual(['forward', 'back', 'forward']);
  } finally {
    board.unmount();
  }
});
