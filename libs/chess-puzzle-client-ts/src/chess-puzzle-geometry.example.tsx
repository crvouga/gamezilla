import { expect } from 'storybook/test';
import { puzzleRectangle } from './puzzle-rectangle.example';

export async function assertStablePuzzleRectangle(
  canvas: HTMLElement,
  before: ReturnType<typeof puzzleRectangle>,
  step: 'solved' | 'wrong-move' | 'retry' | 'keyboard-help'
) {
  const after = puzzleRectangle(canvas);
  for (const edge of ['left', 'top', 'width', 'height'] as const)
    await expect(
      Math.abs(after[edge] - before[edge]),
      `${step} ${edge}: ${JSON.stringify({ before, after })}`
    ).toBeLessThanOrEqual(1);
}

export async function assertPuzzleTouchSize(canvas: HTMLElement) {
  const board = puzzleRectangle(canvas);
  const chrome = 2 * 16 + 16 + 4 + 2 * 2;
  const view = canvas.ownerDocument.defaultView;
  const height =
    view && view.innerWidth > view.innerHeight
      ? view.innerHeight - (53 + 48 + 3 + 20 + 4 + 2)
      : Number.POSITIVE_INFINITY;
  const minimum = Math.min(320, canvas.clientWidth - chrome, height);
  await expect(board.width).toBeGreaterThanOrEqual(minimum);
}
