import { expect, fireEvent, within } from 'storybook/test';

export async function cutThroughWithPointer(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const board = canvas.getByTestId('numberlink-board');
  const capture = board.setPointerCapture;
  const release = board.releasePointerCapture;
  board.setPointerCapture = () => undefined;
  board.releasePointerCapture = () => undefined;
  const point = (cell: number) => {
    const box = board.getBoundingClientRect();
    return {
      clientX: box.left + (((cell % 5) + 0.5) * box.width) / 5,
      clientY: box.top + ((Math.floor(cell / 5) + 0.5) * box.height) / 5,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      button: 0,
      buttons: 1,
    };
  };
  const draw = async (cells: number[]) => {
    const [start, ...rest] = cells;
    if (start === undefined) throw new Error('Missing start');
    await fireEvent.pointerDown(board, point(start));
    for (const cell of rest) await fireEvent.pointerMove(board, point(cell));
    await fireEvent.pointerUp(board, point(cells.at(-1) ?? start));
  };
  try {
    await draw([0, 1, 2, 3, 8, 13]);
    await expect(
      canvas.getByRole('button', { name: 'D3: endpoint 1, connected' })
    ).toBeInTheDocument();
    await draw([5, 6, 7, 8]);
    await expect(
      canvas.getByRole('button', { name: 'D2: path 3, unfinished' })
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'D3: endpoint 1, unfinished' })
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: 'D1: path 1, unfinished' })
    ).toBeInTheDocument();
  } finally {
    board.setPointerCapture = capture;
    board.releasePointerCapture = release;
  }
}
