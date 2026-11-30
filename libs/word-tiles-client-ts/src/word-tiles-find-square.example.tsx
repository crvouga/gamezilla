import { expect, userEvent, waitFor, within } from 'storybook/test';
import { assertClear } from './word-tiles-geometry.example';
import { boardViewButton, boardViewTools } from './word-tiles-view.example';

async function findSquare(
  canvasElement: HTMLElement,
  testId: string,
  id: string
): Promise<HTMLElement> {
  const tools = await boardViewTools(canvasElement);
  await userEvent.click(tools.getByRole('button', { name: 'Find a square' }));
  const page = within(canvasElement.ownerDocument.body);
  await userEvent.click(page.getByTestId(`${testId}-map-cell-${id}`));
  const cell = within(canvasElement).getByTestId(`${testId}-cell-${id}`);
  await expect(cell).toHaveFocus();
  await expect(page.queryByRole('dialog')).not.toBeInTheDocument();
  return cell;
}

async function expectWholeSquares(cell: HTMLElement): Promise<void> {
  const board = cell.closest<HTMLElement>('[data-component="WordTileBoard"]');
  const viewport = board?.parentElement;
  if (!board || !viewport) throw new Error('Missing board window');
  const gap = Number.parseFloat(getComputedStyle(board).columnGap);
  const pitch = cell.getBoundingClientRect().width + gap;
  const rowAxis = board.querySelector('[data-axis="row"]');
  const columnAxis = board.querySelector('[data-axis="column"]');
  if (!rowAxis || !columnAxis)
    throw new Error('Missing board coordinate strips');
  const across = viewport.clientWidth - rowAxis.getBoundingClientRect().width;
  const down =
    viewport.clientHeight - columnAxis.getBoundingClientRect().height;
  await expect(Math.abs(across - Math.round(across / pitch) * pitch)).toBe(0);
  await expect(Math.abs(down - Math.round(down / pitch) * pitch)).toBe(0);
  await waitFor(async () => {
    await expect(viewport.scrollLeft % pitch).toBe(0);
    await expect(viewport.scrollTop % pitch).toBe(0);
  });
}

export async function findAndPlace(
  canvasElement: HTMLElement,
  testId: string
): Promise<void> {
  if (!boardViewButton(canvasElement)) return;
  const canvas = within(canvasElement);
  const corner = canvas.getByTestId(`${testId}-cell-a1`);
  const viewport = corner.closest(
    '[data-component="WordTileBoard"]'
  )?.parentElement;
  if (!viewport) throw new Error('Missing board window');
  await expect(
    corner.getBoundingClientRect().right <=
      viewport.getBoundingClientRect().left + 1
  ).toBe(true);
  await assertClear(await findSquare(canvasElement, testId, 'a1'));
  await expectWholeSquares(corner);
  const star = await findSquare(canvasElement, testId, 'h8');
  await assertClear(star);
  await expectWholeSquares(star);
  await userEvent.click(canvas.getByTestId(`${testId}-rack-11`));
  await userEvent.click(star);
  await expect(star).toHaveAttribute('data-state', 'tentative');
  await userEvent.click(star);
  await expect(star).toHaveAttribute('data-state', 'empty');
}
