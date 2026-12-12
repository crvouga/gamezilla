import { expect, within } from 'storybook/test';
import { ancestorsOf } from './quoridor-ancestors';

export async function expectQuoridorActionsFit(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  for (const id of ['action-a9', 'action-i1']) {
    const action = await canvas.findByTestId(`game-session-board-${id}`);
    const view = action.ownerDocument.defaultView;
    if (!view) throw new Error('The story requires a browser window');
    const rect = action.getBoundingClientRect();
    await expect(rect.width).toBeGreaterThan(0);
    await expect(rect.left).toBeGreaterThanOrEqual(0);
    await expect(rect.right).toBeLessThanOrEqual(view.innerWidth);
    await expect(rect.bottom).toBeLessThanOrEqual(view.innerHeight);
    for (const parent of ancestorsOf(action)) {
      const bounds = parent.getBoundingClientRect();
      if (view.getComputedStyle(parent).overflowX !== 'visible') {
        await expect(rect.right).toBeLessThanOrEqual(bounds.right);
        await expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
      }
    }
  }
}
