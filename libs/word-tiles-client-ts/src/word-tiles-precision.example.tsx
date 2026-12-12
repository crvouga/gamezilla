import { expect, within } from 'storybook/test';
import { assertClear } from './word-tiles-geometry.example';

export async function expectPrecisionDefault(
  canvasElement: HTMLElement,
  testId: string
) {
  const canvas = within(canvasElement);
  const board = canvas.getByTestId(testId);
  const phone =
    canvasElement.ownerDocument.defaultView?.matchMedia(
      '(max-width: 639px)'
    ).matches;
  await expect(board).toHaveAttribute('data-enlarged', String(phone));
  if (!phone) return;
  const viewport = canvas.getByRole('region', {
    name: 'Scrollable word board',
  });
  await assertClear(viewport, false);
  const bounds = viewport.getBoundingClientRect();
  await expect(bounds.width).toBeGreaterThanOrEqual(308);
  await expect(bounds.height).toBeGreaterThanOrEqual(308);
  const center = canvas.getByTestId(`${testId}-cell-h8`);
  await assertClear(center);
  await expect(center.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
  await expect(center.getBoundingClientRect().height).toBeGreaterThanOrEqual(
    44
  );
}
export function scrollPuzzleTo(canvasElement: HTMLElement, id: string) {
  const target = within(canvasElement).getByTestId(
    'word-tiles-puzzle-cell-' + id
  );
  target.scrollIntoView({
    behavior: 'instant',
    block: 'center',
    inline: 'center',
  });
}
