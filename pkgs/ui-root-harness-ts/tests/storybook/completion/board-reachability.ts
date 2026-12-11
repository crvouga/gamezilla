import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';

async function clippedFinalCells(page: Page): Promise<string[]> {
  return page.getByTestId('game-session-board').evaluate((board) => {
    const MAX_ANCESTOR_DEPTH = 10_000;
    type Bounds = { left: number; top: number; right: number; bottom: number };
    const clipWithin = (bounds: Bounds, parent: HTMLElement) => {
      const style = getComputedStyle(parent);
      const box = parent.getBoundingClientRect();
      if (style.overflowX !== 'visible') {
        bounds.left = Math.max(bounds.left, box.left + parent.clientLeft);
        bounds.right = Math.min(
          bounds.right,
          box.left + parent.clientLeft + parent.clientWidth
        );
      }
      if (style.overflowY !== 'visible') {
        bounds.top = Math.max(bounds.top, box.top + parent.clientTop);
        bounds.bottom = Math.min(
          bounds.bottom,
          box.top + parent.clientTop + parent.clientHeight
        );
      }
    };
    const visibleBounds = (cell: HTMLElement): Bounds => {
      const bounds: Bounds = {
        left: 0,
        top: 0,
        right: window.innerWidth,
        bottom: window.innerHeight,
      };
      let parent = cell.parentElement;
      for (let depth = 0; depth < MAX_ANCESTOR_DEPTH && parent; depth++) {
        clipWithin(bounds, parent);
        parent = parent.parentElement;
      }
      return bounds;
    };
    const isWithin = (cell: HTMLElement, bounds: Bounds): boolean => {
      const box = cell.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        box.left >= bounds.left - 1 &&
        box.right <= bounds.right + 1 &&
        box.top >= bounds.top - 1 &&
        box.bottom <= bounds.bottom + 1
      );
    };
    const cells = board.querySelectorAll<HTMLElement>(
      '[data-cell="0"], [data-cell="1"], [data-cell="2"], [data-cell="3"], [data-cell="4"], [data-cell="5"], [data-cell="6"], [data-winning="true"]'
    );
    return Array.from(cells).flatMap((cell) =>
      isWithin(cell, visibleBounds(cell))
        ? []
        : [cell.getAttribute('data-testid') ?? 'missing cell identifier']
    );
  });
}

async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: 'disabled' });
  await info.attach(name, { path, contentType: 'image/png' });
}

export async function expectFinalBoardReachable(page: Page, info: TestInfo) {
  const scroller = page.locator('[data-screen^="game-session"]');
  const board = page.getByTestId('game-session-board');
  await expect(scroller).toHaveCount(1);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(0);
  expect(['auto', 'visible']).toContain(
    await scroller.evaluate((element) => getComputedStyle(element).overflowY)
  );
  expect(
    await scroller.evaluate(
      (element) => element.scrollWidth - element.clientWidth
    )
  ).toBeLessThanOrEqual(1);
  await expect(board.locator('[data-cell]')).toHaveCount(42);
  await expect.poll(() => clippedFinalCells(page)).toEqual([]);
  await capture(page, info, 'final-board-first-view');
  await scroller.focus();
  await scroller.press('End');
  await expect
    .poll(() =>
      scroller.evaluate(
        (element) =>
          element.scrollHeight - element.clientHeight - element.scrollTop
      )
    )
    .toBeLessThanOrEqual(1);
  await expect.poll(() => clippedFinalCells(page)).toEqual([]);
  await capture(page, info, 'final-board-after-keyboard-scroll');
  await scroller.press('Home');
  await expect
    .poll(() => scroller.evaluate((element) => element.scrollTop))
    .toBe(0);
  await expect(page.getByTestId('game-session-rematch')).toBeInViewport({
    ratio: 1,
  });
}

export async function expectActionClearOfBoard(
  action: Locator,
  board: Locator
) {
  const actionBox = await action.boundingBox();
  const boardBox = await board.boundingBox();
  if (!actionBox || !boardBox) throw new Error('Missing board or action');
  const bottom = boardBox.y + boardBox.height;
  if (actionBox.y >= bottom) return;
  if (actionBox.x >= boardBox.x + boardBox.width) return;
  const geometry = await board.evaluate((rack) => {
    const rows = [];
    let node: Element | null = rack;
    for (let depth = 0; depth < 10_000 && node; depth++) {
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      rows.push({
        role: node.getAttribute('data-component') ?? node.className,
        y: box.y,
        width: box.width,
        height: box.height,
        room: style.getPropertyValue('--game-board-room'),
        fitted: style.getPropertyValue('--game-stage-room'),
      });
      if (node.hasAttribute('data-game-fixed')) break;
      node = node.parentElement;
    }
    return rows;
  });
  expect(actionBox.y, JSON.stringify(geometry)).toBeGreaterThanOrEqual(bottom);
}
