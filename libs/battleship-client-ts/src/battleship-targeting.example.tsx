import { advanceStoryTime } from '@pkgs/ui-root-client-ts/story-time';
import { expect, userEvent, within } from 'storybook/test';
import { LOCK_ON_MS } from './battleship-board';

export function outlastLockOn(root: HTMLElement): void {
  advanceStoryTime(root, LOCK_ON_MS);
}

export function hasWorkbench(root: HTMLElement): boolean {
  return (
    root.querySelector('[data-testid="game-session-board-region"]') !== null
  );
}

export async function showCell(root: HTMLElement, cell: string) {
  if (!hasWorkbench(root)) return;
  const area =
    Number(cell.charAt(0) >= 'f') +
    Math.floor((Number(cell.slice(1)) - 1) / 2) * 2;
  await userEvent.click(
    within(root).getByTestId(`game-session-board-area-${area}`)
  );
}

export function aimCell(root: HTMLElement, cell: string): HTMLElement {
  return within(root).getByTestId(
    hasWorkbench(root)
      ? `game-session-board-aim-${cell}`
      : `game-session-board-target-${cell}`
  );
}

async function assertWholeBoardAim(root: HTMLElement, aimed: boolean) {
  const canvas = within(root);
  const status = canvas.getByTestId('game-session-board-confirmation');
  const grid = canvas.getByTestId('game-session-board-target-grid');
  await assertTargetViewport(root, [
    status,
    grid,
    canvas.getByTestId('game-session-seat-near'),
  ]);
  await expect(grid.closest('[inert]')).toBeNull();
  await expect(grid.querySelectorAll('[data-cell]')).toHaveLength(100);
  await expect(
    canvas.getByTestId('game-session-board-target-j10').getBoundingClientRect()
      .width
  ).toBeGreaterThanOrEqual(32);
  await expect(grid.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    status.getBoundingClientRect().top
  );
  if (aimed) await expect(status).toHaveTextContent('Locking on J10');
}

export async function assertTargetWorkbench(root: HTMLElement, aimed = false) {
  if (!hasWorkbench(root)) return assertWholeBoardAim(root, aimed);
  const canvas = within(root);
  const status = canvas.getByTestId('game-session-board-confirmation');
  const grid = canvas.getByTestId('game-session-board-target-grid');
  const aim = canvas.getByTestId('game-session-board-aim-grid');
  const region = canvas.getByTestId('game-session-board-region');
  await assertTargetViewport(root, [
    status,
    grid,
    aim,
    region,
    canvas.getByTestId('game-session-board-target-tools'),
    canvas.getByTestId('game-session-seat-near'),
  ]);
  await expect(grid.getBoundingClientRect().width).toBe(
    grid.getBoundingClientRect().height
  );
  await expect(grid.closest('[inert]')).not.toBeNull();
  await expect(grid.querySelectorAll('[data-cell]')).toHaveLength(100);
  for (const cell of [
    ...aim.querySelectorAll<HTMLElement>('[data-cell]'),
    ...region.querySelectorAll<HTMLElement>('button'),
  ]) {
    await assertTargetViewport(root, [cell]);
    await expect(cell.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    await expect(cell.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      44
    );
  }
  await expect(aim.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    status.getBoundingClientRect().top
  );
  if (aimed) await expect(status).toHaveTextContent('Locking on J10');
}

export async function assertTargetViewport(
  root: HTMLElement,
  elements: HTMLElement[]
) {
  const viewport = root.ownerDocument.defaultView;
  if (viewport === null)
    throw new Error('Target board requires a browser viewport');
  for (const element of elements) {
    const bounds = element.getBoundingClientRect();
    await expect(bounds.left).toBeGreaterThanOrEqual(0);
    await expect(bounds.top).toBeGreaterThanOrEqual(0);
    await expect(bounds.right).toBeLessThanOrEqual(viewport.innerWidth);
    await expect(bounds.bottom, element.dataset['testid']).toBeLessThanOrEqual(
      viewport.innerHeight
    );
  }
}
