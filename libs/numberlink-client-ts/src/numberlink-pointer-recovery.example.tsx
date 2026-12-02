import { expect, fireEvent, userEvent, within } from 'storybook/test';
import { numberlinkGeometry } from './numberlink-geometry.example';

type Point = (cell: number) => PointerEventInit;

async function drawCoalescedTurn(board: HTMLElement, point: Point) {
  await fireEvent.pointerDown(board, point(0));
  await expect(
    board
      .querySelector('[data-cell="13"]')
      ?.querySelector('[data-tracing="true"]')
  ).toBeVisible();
  const move = new PointerEvent('pointermove', {
    ...point(13),
    bubbles: true,
  });
  Object.defineProperty(move, 'getCoalescedEvents', {
    value: () => [new PointerEvent('pointermove', point(3))],
  });
  await fireEvent(board, move);
  await fireEvent.pointerUp(board, point(13));
}

function pointAt(board: HTMLElement): Point {
  return (cell: number) => {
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
}

/** Stubs pointer capture on the board and returns the function that restores it. */
function withoutPointerCapture(board: HTMLElement): () => void {
  const capture = board.setPointerCapture;
  const release = board.releasePointerCapture;
  board.setPointerCapture = () => undefined;
  board.releasePointerCapture = () => undefined;
  return () => {
    board.setPointerCapture = capture;
    board.releasePointerCapture = release;
  };
}

async function drawCells(
  board: HTMLElement,
  point: Point,
  cells: number[],
  cancel = false
): Promise<void> {
  const start = cells[0];
  if (start === undefined) throw new Error('Missing start');
  await fireEvent.pointerDown(board, point(start));
  for (const cell of cells.slice(1))
    await fireEvent.pointerMove(board, point(cell));
  const end = cells.at(-1) ?? start;
  if (cancel) await fireEvent.pointerCancel(board, point(end));
  else await fireEvent.pointerUp(board, point(end));
}

async function exerciseRecovery(
  canvasElement: HTMLElement,
  board: HTMLElement,
  point: Point,
  undoTop: Awaited<ReturnType<typeof numberlinkGeometry>>
) {
  const canvas = within(canvasElement);
  const draw = (cells: number[], cancel = false) =>
    drawCells(board, point, cells, cancel);
  await draw([0, 1, 2], true);
  await expect(
    canvas.getByRole('button', { name: 'B1: empty' })
  ).toBeInTheDocument();
  await draw([0, 1, 2, 1]);
  await expect(
    canvas.getByRole('button', { name: 'B1: path 1, unfinished' })
  ).toBeInTheDocument();
  await expect(
    canvas.getByRole('button', { name: 'C1: empty' })
  ).toBeInTheDocument();
  await drawCoalescedTurn(board, point);
  await expect(
    canvas.getByRole('button', { name: 'A1: endpoint 1, connected' })
  ).toBeInTheDocument();
  await expect(await numberlinkGeometry(canvasElement)).toBe(undoTop);
  await userEvent.click(canvas.getByRole('button', { name: 'Remove a path' }));
  await userEvent.click(
    within(document.body).getByRole('option', { name: 'Remove path 1' })
  );
  await expect(
    canvas.getByRole('button', { name: 'B1: empty' })
  ).toBeInTheDocument();
  await expect(
    canvas.getByRole('button', { name: 'A1: endpoint 1, unfinished' })
  ).toBeInTheDocument();
  await draw([0, 1, 2, 3, 8, 13]);
  await expect(
    canvas.getByRole('button', { name: 'D3: endpoint 1, connected' })
  ).toBeInTheDocument();
}

export async function recoverWithPointer(canvasElement: HTMLElement) {
  const undoTop = await numberlinkGeometry(canvasElement);
  const board = within(canvasElement).getByTestId('numberlink-board');
  const restore = withoutPointerCapture(board);
  try {
    await exerciseRecovery(canvasElement, board, pointAt(board), undoTop);
  } finally {
    restore();
  }
}
