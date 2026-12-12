import { expect } from 'storybook/test';
export async function checkSetupScreenOnPhone(
  root: HTMLElement
): Promise<void> {
  const find = (selector: string) => {
    const element = root.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Missing ${selector}`);
    return element;
  };
  const at = (id: string) => find(`[data-testid="game-session-${id}"]`);
  for (const id of ['setup-random', 'place-back']) {
    const label = at(id).firstElementChild;
    if (!label) throw new Error(`Missing the label of ${id}`);
    await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
  }

  const dock = find('[data-component="GameLobbyDock"]');
  await expect(dock.querySelectorAll('button')).toHaveLength(2);
  const screenTop = find(
    '[data-component="GameLobbyScreen"]'
  ).getBoundingClientRect().top;
  const dockTop = dock.getBoundingClientRect().top + 1;
  for (const id of ['setup-grid', 'setup-guidance']) {
    const bounds = at(id).getBoundingClientRect();
    await expect(bounds.top).toBeGreaterThanOrEqual(screenTop);
    await expect(bounds.bottom).toBeLessThanOrEqual(dockTop);
  }
}
