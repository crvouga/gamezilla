import { expect, within } from 'storybook/test';
import { ancestorsOf } from './quoridor-ancestors';

export async function expectHillPassVisible(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const guidance = await canvas.findByTestId('game-session-board-wall-status');
  await expect(guidance).toHaveTextContent(/pass/i);
  await expect(guidance).not.toHaveTextContent(
    /choose a marked square|move to a marked square|tap a square/i
  );
  for (const mode of ['move', 'h', 'v']) {
    await expect(
      canvas.queryByTestId(`game-session-board-mode-${mode}`)
    ).not.toBeInTheDocument();
  }
  const pass = await canvas.findByTestId('game-session-board-action-pass');
  const window = pass.ownerDocument.defaultView;
  if (window === null) throw new Error('Hill story has no browser window');
  await expect(pass).toBeVisible();
  await expect(pass).toBeEnabled();
  const bounds = pass.getBoundingClientRect();
  await expect(bounds.width).toBeGreaterThan(0);
  await expect(bounds.height).toBeGreaterThan(0);
  await expect(bounds.left).toBeGreaterThanOrEqual(0);
  await expect(bounds.top).toBeGreaterThanOrEqual(0);
  await expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
  await expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
  for (const parent of ancestorsOf(pass)) {
    const style = window.getComputedStyle(parent);
    const clip = parent.getBoundingClientRect();
    if (style.overflowX !== 'visible') {
      await expect(bounds.left).toBeGreaterThanOrEqual(clip.left);
      await expect(bounds.right).toBeLessThanOrEqual(clip.right);
    }
    if (style.overflowY !== 'visible') {
      await expect(bounds.top).toBeGreaterThanOrEqual(clip.top);
      await expect(bounds.bottom).toBeLessThanOrEqual(clip.bottom);
    }
  }
  return pass;
}

export async function expectHillDestinationVisible(canvasElement: HTMLElement) {
  const goal = within(canvasElement).getByTestId(
    'game-session-board-action-e5'
  );
  await expect(goal).toHaveAccessibleName(/Central hill/i);
  await expect(goal).toHaveTextContent('★');
  await expect(goal).toHaveAttribute('data-goal', 'true');
  const view = goal.ownerDocument.defaultView;
  if (!view) throw new Error('Hill story has no browser window');
  await expect(view.getComputedStyle(goal).backgroundImage).toContain(
    'linear-gradient'
  );
  const bounds = goal.getBoundingClientRect();
  await expect(bounds.width).toBeGreaterThan(0);
  await expect(bounds.height).toBeGreaterThan(0);
  await expect(bounds.left).toBeGreaterThanOrEqual(0);
  await expect(bounds.top).toBeGreaterThanOrEqual(0);
  await expect(bounds.right).toBeLessThanOrEqual(view.innerWidth);
  await expect(bounds.bottom).toBeLessThanOrEqual(view.innerHeight);
}
