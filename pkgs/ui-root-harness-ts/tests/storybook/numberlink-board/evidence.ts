import { writeFile } from 'node:fs/promises';
import { expect, type Page, type TestInfo } from '@playwright/test';
import axe from 'axe-core';

export async function openStory(
  page: Page,
  story = 'screens-games-numberlink-puzzle--draw-paths'
) {
  await page.addInitScript(() => {
    (
      globalThis as { __STORYBOOK_HIGHLIGHT_INITIALIZED?: boolean }
    ).__STORYBOOK_HIGHLIGHT_INITIALIZED = true;
  });
  await page.goto(
    `/iframe.html?id=${story}&viewMode=story&globals=motion:system`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    window.onkeydown = null;
  });
}

const CELLS = '[data-testid^="numberlink-board-cell-"]';

export async function expectConnectedPairs(page: Page, pairs: number) {
  await expect(page.locator(`${CELLS}[data-connected="true"]`)).toHaveCount(
    pairs * 2
  );
}

export async function expectCoveredCells(
  page: Page,
  covered: number,
  total: number,
  openEndpoints = 0
) {
  await expect(page.locator(`${CELLS}[aria-label$=": empty"]`)).toHaveCount(
    total - covered - openEndpoints
  );
}

export async function attachJson(info: TestInfo, name: string, value: unknown) {
  const path = info.outputPath(`${name}.json`);
  await writeFile(path, JSON.stringify(value, null, 2));
  await info.attach(name, { path, contentType: 'application/json' });
}

export async function openBoard(
  page: Page,
  story = 'screens-games-numberlink-puzzle--draw-paths'
) {
  await openStory(page, story);
  await page.getByTestId('numberlink-board').scrollIntoViewIfNeeded();
}

export async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await info.attach(name, { path, contentType: 'image/png' });
  const geometry = await page.evaluate(() => {
    const selectors = [
      '[data-testid="numberlink-board"]',
      '[data-testid="puzzle-attempt-panel"]',
      '[data-testid="puzzle-attempt-figures"]',
    ];
    return selectors.map((selector) => {
      const element = document.querySelector(selector);
      const box = element?.getBoundingClientRect();
      return {
        selector,
        box: box
          ? { x: box.x, y: box.y, width: box.width, height: box.height }
          : null,
        text: element?.textContent,
      };
    });
  });
  await attachJson(info, `${name}-geometry`, geometry);
}

export async function accessibility(page: Page, info: TestInfo) {
  await page.addScriptTag({ content: axe.source });
  const results = await page.evaluate(async () => {
    const scanner = (window as unknown as { axe: typeof axe }).axe;
    const root = document.querySelector<HTMLElement>('#storybook-root');
    if (!root) throw new Error('Storybook canvas is missing');
    return scanner.run(root);
  });
  await attachJson(info, 'accessibility', results.violations);
  await attachJson(
    info,
    'accessibility-incomplete',
    results.incomplete.map((rule) => ({
      id: rule.id,
      nodes: rule.nodes.length,
      reasons: [
        ...new Set(
          rule.nodes.flatMap((node) =>
            [...node.any, ...node.all, ...node.none].map(
              (check) =>
                (check.data as { messageKey?: string } | null)?.messageKey ??
                check.id
            )
          )
        ),
      ],
    }))
  );
  expect(
    results.violations.filter(
      (item) => item.impact === 'serious' || item.impact === 'critical'
    )
  ).toEqual([]);
}

export async function center(page: Page, index: number) {
  const cell = page.getByTestId(`numberlink-board-cell-${index}`);
  const box = await cell.boundingBox();
  if (!box) throw new Error(`Missing cell ${index}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function mousePath(page: Page, cells: readonly number[]) {
  const first = cells[0];
  if (first === undefined) throw new Error('A mouse path needs a start');
  const start = await center(page, first);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (const cell of cells.slice(1)) {
    const point = await center(page, cell);
    await page.mouse.move(point.x, point.y);
  }
  await page.mouse.up();
}

export async function touchPath(page: Page, cells: readonly number[]) {
  const session = await page.context().newCDPSession(page);
  const first = cells[0];
  if (first === undefined) throw new Error('A touch path needs a start');
  const start = await center(page, first);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...start, id: 1 }],
  });
  for (const cell of cells.slice(1)) {
    const point = await center(page, cell);
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...point, id: 1 }],
    });
  }
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await session.detach();
}
