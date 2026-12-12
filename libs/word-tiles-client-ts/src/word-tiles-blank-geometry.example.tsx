import { expect, waitFor, within } from 'storybook/test';
import { assertClear } from './word-tiles-geometry.example';

export async function expectBlankTargets(
  canvasElement: HTMLElement,
  testId: string
) {
  const canvas = within(canvasElement);
  await expect(
    canvas.getAllByText(/^Choose the letter your blank plays\.?$/)
  ).toHaveLength(1);
  const dialog = canvas.getByRole('dialog', {
    name: 'Choose the letter your blank plays',
  });
  await waitFor(async () => {
    const first = canvas
      .getByTestId(`${testId}-blank-A`)
      .getBoundingClientRect();
    await expect(Math.min(first.width, first.height)).toBeGreaterThanOrEqual(
      44
    );
  });
  const context = canvas.getByTestId(`${testId}-blank-context`);
  await assertClear(context);
  await expect(context).toHaveTextContent(
    testId === 'word-tiles-puzzle'
      ? 'Target: 20 points'
      : 'Scores: Amber 0, Teal 0'
  );
  await expect(context).toHaveTextContent(
    testId === 'word-tiles-puzzle' ? 'Blank at j8' : 'Blank at h8'
  );
  await expect(context.querySelectorAll('[data-blank]')).toHaveLength(21);
  await expect(context.querySelectorAll('[data-blank="true"]')).toHaveLength(1);
  await assertClear(
    within(dialog).getByRole('button', { name: 'Cancel blank placement' })
  );
  const viewport = canvas.getByRole('region', {
    name: 'Scrollable word board',
  });
  const bounds = viewport.getBoundingClientRect();
  await expect(bounds.width).toBeGreaterThanOrEqual(308);
  await expect(bounds.height).toBeGreaterThanOrEqual(308);
  await expect(bounds.top).toBeGreaterThanOrEqual(0);
  await expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
  const boxes: DOMRect[] = [];
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const button = canvas.getByTestId(`${testId}-blank-${letter}`);
    const box = button.getBoundingClientRect();
    await expect(box.width).toBeGreaterThanOrEqual(44);
    await expect(box.height).toBeGreaterThanOrEqual(44);
    await assertClear(button);
    for (const previous of boxes) {
      await expect(
        box.right + 4 <= previous.left ||
          box.left >= previous.right + 4 ||
          box.bottom + 4 <= previous.top ||
          box.top >= previous.bottom + 4
      ).toBe(true);
    }
    boxes.push(box);
  }
}
