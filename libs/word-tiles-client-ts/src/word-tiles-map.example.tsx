import { expect, userEvent, within } from 'storybook/test';
import { assertClear } from './word-tiles-geometry.example';
import { boardViewTools, closeBoardView } from './word-tiles-view.example';

export async function expectBoardMap(
  canvasElement: HTMLElement,
  testId: string
) {
  const canvas = within(canvasElement);
  const trigger = (await boardViewTools(canvasElement)).getByRole('button', {
    name: 'Find a square',
  });
  await assertClear(trigger);
  const original = canvas.getByTestId(`${testId}-cell-h8`);
  const state = original.getAttribute('data-state');
  await userEvent.click(trigger);
  const page = within(canvasElement.ownerDocument.body);
  const map = page.getByTestId(`${testId}-map`);
  const viewport = map.parentElement;
  if (!viewport) throw new Error('Missing map viewport');
  await assertClear(viewport);
  await expect(map.getBoundingClientRect().width).toBeGreaterThanOrEqual(280);
  await expect(map.querySelectorAll('[data-cell]')).toHaveLength(225);
  const intersection = page.getByTestId(`${testId}-map-cell-h8`);
  await expect(intersection).toHaveTextContent(original.textContent);
  await userEvent.click(intersection);
  await expect(original).toHaveFocus();
  await expect(original).toHaveAttribute('data-state', state ?? 'empty');
  await expect(page.queryByRole('dialog')).not.toBeInTheDocument();
  await assertClear(original);
  const again = (await boardViewTools(canvasElement)).getByRole('button', {
    name: 'Find a square',
  });
  await userEvent.click(again);
  await userEvent.keyboard('{Escape}');
  await expect(again).toHaveFocus();
  await closeBoardView(canvasElement);
}
