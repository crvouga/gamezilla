import { expect, test } from 'bun:test';
import { flush } from 'solid-js';
import { mountBoard } from './board-fixture';

test('a finger can hold an empty square to inspect, pan to a bound and tap a transformed piece', () => {
  const board = mountBoard();
  try {
    const viewport = board.host.closest<HTMLElement>('[data-chess-inspection]');
    if (!viewport) throw new Error('Missing inspection viewport');
    viewport.getBoundingClientRect = board.host.getBoundingClientRect;
    const touch = { pointerType: 'touch' } as const;
    board.down({ ...touch, square: 'e4' });
    board.clock.advance(550);
    board.up({ ...touch, square: 'e4' });
    flush();
    expect(viewport.dataset['chessInspection']).toBe('magnified');
    board.down({ ...touch, at: { x: 200, y: 200 } });
    board.move({ ...touch, at: { x: 900, y: 900 } });
    board.up({ ...touch, at: { x: 900, y: 900 } });
    board.down({ ...touch, at: { x: 40, y: 40 } });
    board.up({ ...touch, at: { x: 40, y: 40 } });
    flush();
    expect(viewport.textContent).toContain('a8, Black rook');
    expect(board.moves).toEqual([]);
    viewport.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    flush();
    expect(viewport.dataset['chessInspection']).toBe('fit');
    board.down({ ...touch, square: 'e2' });
    board.move({ ...touch, square: 'e4' });
    board.up({ ...touch, square: 'e4' });
    expect(board.moves).toEqual(['e2e4']);
  } finally {
    board.unmount();
  }
});

test('review taps, swipes and keyboard navigation never submit a move', () => {
  const events: string[] = [];
  const board = mountBoard({
    interactive: false,
    onBrowse: (dir) => events.push(dir),
  });
  try {
    const viewport = board.host.closest<HTMLElement>('[data-chess-inspection]');
    if (!viewport) throw new Error('missing viewport');
    viewport.getBoundingClientRect = board.host.getBoundingClientRect;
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
    board.host.dispatchEvent(
      new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })
    );
    board.up({ square: 'g4' });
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
    const viewport = board.host.closest<HTMLElement>('[data-chess-inspection]');
    if (!viewport) throw new Error('missing viewport');
    viewport.getBoundingClientRect = board.host.getBoundingClientRect;
    const first = { pointerType: 'touch', pointerId: 1 } as const;
    const second = { pointerType: 'touch', pointerId: 2 } as const;
    board.down({ ...first, square: 'e2' });
    board.move({ ...first, square: 'e4' });
    board.down({ ...second, square: 'f4' });
    board.move({ ...second, square: 'h4' });
    board.up({ ...first, square: 'e4' });
    board.up({ ...second, square: 'h4' });
    flush();
    expect(viewport.dataset['chessInspection']).toBe('magnified');
    expect(board.moves).toEqual([]);
    expect(events).toEqual([]);
  } finally {
    board.unmount();
  }
});

test('ordinary wheel zoom is local to a focused board and leaves browser shortcuts alone', () => {
  const board = mountBoard();
  try {
    const wheel = (metaKey = false) => {
      const e = new WheelEvent('wheel', {
        deltaY: -100,
        metaKey,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(e, 'metaKey', { value: metaKey });
      return board.host.dispatchEvent(e);
    };
    board.host.blur();
    expect(wheel()).toBe(true);
    board.host.focus();
    expect(wheel(true)).toBe(true);
    expect(wheel()).toBe(false);
    flush();
    expect(
      board.host.closest('[data-chess-inspection="magnified"]')
    ).toBeTruthy();
  } finally {
    board.unmount();
  }
});
