import { expect, test } from 'bun:test';
import { fireEvent, screen } from '@solidjs/testing-library';
import { mountBoard } from './board-fixture';

// regression: chess-promotion-silhouette-only
test('a7 to a8 offers visible named promotions and cancellation before committing', () => {
  const board = mountBoard({ fen: '7k/P7/8/8/8/8/8/7K w - - 0 1' });
  const promote = () => {
    board.down({ square: 'a7' });
    board.up({ square: 'a7' });
    board.down({ square: 'a8' });
    board.up({ square: 'a8' });
  };
  promote();
  expect(screen.getByRole('heading', { name: 'Promote pawn' })).toBeTruthy();
  for (const name of ['Queen', 'Rook', 'Bishop', 'Knight']) {
    expect(screen.getByRole('button', { name }).textContent).toContain(name);
  }
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Queen' })
  );
  fireEvent.keyDown(screen.getByRole('button', { name: 'Queen' }), {
    key: 'Escape',
  });
  expect(board.moves).toEqual([]);
  promote();
  fireEvent.click(screen.getByRole('button', { name: 'Knight' }));
  expect(screen.getByRole('button', { name: 'a8, White knight' })).toBeTruthy();
  expect(board.moves).toEqual(['a7a8']);
  board.unmount();
});

test('promotion arrows wrap in visual order without committing a move', () => {
  const board = mountBoard({ fen: '7k/P7/8/8/8/8/8/7K w - - 0 1' });
  try {
    for (const square of ['a7', 'a8'] as const) {
      board.down({ square });
      board.up({ square });
    }
    const choice = (name: string) => screen.getByRole('button', { name });
    fireEvent.keyDown(choice('Queen'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(choice('Knight'));
    fireEvent.keyDown(choice('Knight'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(choice('Queen'));
    expect(board.moves).toEqual([]);
  } finally {
    board.unmount();
  }
});

test('the touch that opens promotion cannot also choose a piece', () => {
  const board = mountBoard({ fen: '7k/P7/8/8/8/8/8/7K w - - 0 1' });
  try {
    for (const square of ['a7', 'a8'] as const) {
      board.down({ square });
      board.up({ square });
    }
    const queen = screen.getByRole('button', { name: 'Queen' });
    fireEvent.click(queen, { detail: 1 });
    expect(board.moves).toEqual([]);
    const knight = screen.getByRole('button', { name: 'Knight' });
    fireEvent.pointerDown(knight);
    fireEvent.pointerUp(knight);
    fireEvent.click(knight, { detail: 1 });
    expect(
      screen.getByRole('button', { name: 'a8, White knight' })
    ).toBeTruthy();
  } finally {
    board.unmount();
  }
});
