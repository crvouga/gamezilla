import { expect, within } from 'storybook/test';
import {
  expectQuoridorTargetVisible,
  expectQuoridorWorkingArea,
} from './quoridor-precision.example';

export async function expectQuoridorSpatialArea(canvasElement: HTMLElement) {
  await expectQuoridorWorkingArea(canvasElement);
  const canvas = within(canvasElement);
  const board = canvas.getByTestId('game-session-board');
  const view = canvasElement.ownerDocument.defaultView;
  if (!view) throw new Error('The story requires a browser window');
  const minimum =
    view.innerWidth >= 1000 ? 440 : Math.min(view.innerWidth - 32, 364);
  await expect(board.getBoundingClientRect().width).toBeGreaterThanOrEqual(
    minimum
  );
  if (canvas.queryByTestId('game-session-board-coordinates')) return;
  for (const name of ['Horizontal wall', 'Vertical wall'])
    await expect(canvas.getByRole('button', { name })).toHaveTextContent(name);
}

export async function expectQuoridorWallPreview(
  canvasElement: HTMLElement,
  options: { readonly refused?: boolean } = {}
) {
  const canvas = within(canvasElement);
  const view = canvasElement.ownerDocument.defaultView;
  if (!view) throw new Error('The story requires a browser window');
  await expectQuoridorSpatialArea(canvasElement);
  for (const id of ['wall-commit', 'wall-cancel'])
    await expectQuoridorTargetVisible(
      canvas.getByTestId(`game-session-board-${id}`)
    );
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  const marked = (kind: 'edge' | 'preview-edge') =>
    [
      ...canvasElement.querySelectorAll(
        '[data-testid^="game-session-board-action-"]'
      ),
    ].flatMap((cell) =>
      sides
        .filter((side) => cell.getAttribute(`data-${kind}-${side}`) === 'true')
        .map((side) => ({ cell, side }))
    );
  const previews = marked('preview-edge');
  if (options.refused === true)
    await expect(previews.length).toBeLessThanOrEqual(4);
  else await expect(previews.length).toBe(4);
  for (const { cell } of previews)
    await expect(cell.getBoundingClientRect().width).toBeGreaterThanOrEqual(
      view.innerWidth >= 1000 ? 40 : 32
    );
  const bar = canvasElement.querySelector('[data-preview-wall]');
  if (!bar) throw new Error('The proposed wall is not drawn');
  const style = view.getComputedStyle(bar, '::after');
  const long = Math.max(parseFloat(style.width), parseFloat(style.height));
  await expect(long).toBeGreaterThan(bar.getBoundingClientRect().width * 2);
}
