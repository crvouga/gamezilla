import { expect, type Page, type TestInfo, test } from '@playwright/test';
import {
  accessibility,
  attachJson,
  capture,
  center,
  expectConnectedPairs,
  expectCoveredCells,
  mousePath,
  openBoard,
} from '../numberlink-board/evidence';

function routeKey(previous: number | undefined, current: number | undefined) {
  if (current === undefined || previous === undefined)
    throw new Error('Missing deterministic route cell');
  const keys: Record<number, string> = {
    1: 'ArrowRight',
    '-1': 'ArrowLeft',
    5: 'ArrowDown',
    '-5': 'ArrowUp',
  };
  const key = keys[current - previous];
  if (key === undefined)
    throw new Error('Non-adjacent deterministic route cells');
  return key;
}

type Box = { x: number; y: number; width: number; height: number };
type Edges = { left: number; top: number; right: number; bottom: number };
type InkMetrics = {
  fontBoundingBoxAscent: number;
  fontBoundingBoxDescent: number;
  actualBoundingBoxAscent: number;
  actualBoundingBoxDescent: number;
};
type LabelMeasure = {
  text: Box;
  ring: Box;
  border: number;
  fontSize: string;
  ink: InkMetrics | null;
};
type CellMeasure = {
  name: string | null;
  box: Box;
  label: LabelMeasure | null;
};

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function edgesOf(box: Box): Edges {
  return {
    left: Math.min(box.x, box.x + box.width),
    right: Math.max(box.x, box.x + box.width),
    top: Math.min(box.y, box.y + box.height),
    bottom: Math.max(box.y, box.y + box.height),
  };
}

function roundedEdges(box: Box): number[] {
  const { left, top, right, bottom } = edgesOf(box);
  return [left, top, right, bottom].map(round);
}

function inkOf(text: Box, metrics: InkMetrics | null): [number, number] | null {
  if (metrics === null) return null;
  const { top, bottom } = edgesOf(text);
  return [
    top + metrics.fontBoundingBoxAscent - metrics.actualBoundingBoxAscent,
    bottom - metrics.fontBoundingBoxDescent + metrics.actualBoundingBoxDescent,
  ];
}

function inside(outer: Edges, inner: Edges): boolean {
  return (
    inner.left >= outer.left &&
    inner.right <= outer.right &&
    inner.top >= outer.top &&
    inner.bottom <= outer.bottom
  );
}

function labelFits(cell: Box, label: LabelMeasure): boolean {
  const ink = inkOf(label.text, label.ink);
  if (ink === null) return false;
  const ring = edgesOf(label.ring);
  const border = label.border;
  const innerRing = edgesOf({
    x: ring.left + border - 0.5,
    y: ring.top + border - 0.5,
    width: label.ring.width - 2 * border + 1,
    height: label.ring.height - 2 * border + 1,
  });
  const glyphs = edgesOf({
    x: edgesOf(label.text).left,
    y: ink[0],
    width: label.text.width,
    height: ink[1] - ink[0],
  });
  return inside(innerRing, glyphs) && inside(edgesOf(cell), ring);
}

function cellRow(cell: CellMeasure) {
  const label = cell.label;
  const ink = label ? inkOf(label.text, label.ink) : null;
  return {
    name: cell.name,
    width: cell.box.width,
    height: cell.box.height,
    text: label ? roundedEdges(label.text) : null,
    ink: ink ? ink.map(round) : null,
    ring: label ? roundedEdges(label.ring) : null,
    border: label ? label.border : 0,
    fontSize: label ? label.fontSize : null,
    labelFits: label === null || labelFits(cell.box, label),
  };
}

async function cellGeometry(page: Page) {
  const measured = await page
    .getByTestId('numberlink-board')
    .evaluate((board): CellMeasure[] => {
      const context = document.createElement('canvas').getContext('2d');
      const boxOf = (rect: DOMRect): Box => ({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      });
      const inkMetricsOf = (
        label: HTMLElement,
        style: CSSStyleDeclaration
      ): InkMetrics | null => {
        if (!context) return null;
        context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const metrics = context.measureText(label.textContent);
        return {
          fontBoundingBoxAscent: metrics.fontBoundingBoxAscent,
          fontBoundingBoxDescent: metrics.fontBoundingBoxDescent,
          actualBoundingBoxAscent: metrics.actualBoundingBoxAscent,
          actualBoundingBoxDescent: metrics.actualBoundingBoxDescent,
        };
      };
      const measureLabel = (label: HTMLElement): LabelMeasure => {
        const range = document.createRange();
        range.selectNodeContents(label);
        const style = getComputedStyle(label);
        return {
          text: boxOf(range.getBoundingClientRect()),
          ring: boxOf(label.getBoundingClientRect()),
          border: Number.parseFloat(style.borderLeftWidth),
          fontSize: style.fontSize,
          ink: inkMetricsOf(label, style),
        };
      };
      return [...board.querySelectorAll('button')].map((cell) => {
        const label = cell.querySelector('span');
        return {
          name: cell.getAttribute('aria-label'),
          box: boxOf(cell.getBoundingClientRect()),
          label: label ? measureLabel(label) : null,
        };
      });
    });
  return measured.map(cellRow);
}

async function fitsNarrowCells(page: Page, info: TestInfo, story: string) {
  await openBoard(page, `screens-games-numberlink-puzzle--${story}`);
  await capture(page, info, 'fresh');
  const geometry = await cellGeometry(page);
  await attachJson(info, 'cell-geometry', geometry);
  const columns = story === 'dense-board' ? 20 : 5;
  await mousePath(
    page,
    Array.from({ length: columns }, (_, index) => index)
  );
  await capture(page, info, 'first-pair-connected');
  await expectConnectedPairs(page, 1);
  await accessibility(page, info);
  expect(geometry.every((cell) => cell.labelFits)).toBe(true);
}

async function inspectDisabledBoard(page: Page, info: TestInfo) {
  await openBoard(page, 'screens-games-numberlink-puzzle--disabled');
  await capture(page, info, 'disabled');
  await mousePath(page, [0, 1, 2, 3, 8, 13]);
  const first = page.getByTestId('numberlink-board-cell-0');
  await first.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('numberlink-board-cell-1')).toBeFocused();
  await expect(
    page.getByTestId('numberlink-board-cell-1')
  ).toHaveAccessibleName('B1: empty');
  await expect(first).toHaveAttribute('aria-disabled', 'true');
  await expectConnectedPairs(page, 0);
  await capture(page, info, 'inspected-without-drawing');
  await accessibility(page, info);
}

async function solveWithKeyboard(page: Page, info: TestInfo) {
  await openBoard(page);
  const before = await page.getByTestId('numberlink-board').boundingBox();
  await capture(page, info, 'fresh');
  for (const path of [
    [0, 1, 2, 3, 8, 13],
    [4, 9, 14, 19, 18],
    [5, 6, 7, 12, 17],
    [10, 11, 16],
    [15, 20, 21, 22, 23, 24],
  ]) {
    await page.getByTestId(`numberlink-board-cell-${path[0]}`).focus();
    await page.keyboard.press('Enter');
    for (let index = 1; index < path.length; index++) {
      await page.keyboard.press(routeKey(path[index - 1], path[index]));
    }
    await page.keyboard.press('Enter');
  }
  await expectConnectedPairs(page, 5);
  await expectCoveredCells(page, 25, 25);
  expect(await page.getByTestId('numberlink-board').boundingBox()).toEqual(
    before
  );
  await expect(page.getByTestId('numberlink-remove-path')).toBeDisabled();
  await capture(page, info, 'solved');
  await accessibility(page, info);
}

async function interruptTouchPath(page: Page, info: TestInfo) {
  await openBoard(page);
  await mousePath(page, [0, 1, 2, 3, 8, 13]);
  await capture(page, info, 'saved-before-interruption');
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...(await center(page, 5)), id: 1 }],
  });
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ ...(await center(page, 6)), id: 1 }],
  });
  await capture(page, info, 'provisional');
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchCancel',
    touchPoints: [],
  });
  await session.detach();
  await expect(
    page.getByTestId('numberlink-board-cell-6')
  ).toHaveAccessibleName('B2: empty');
  await expectConnectedPairs(page, 1);
  await capture(page, info, 'interrupted-saved-path-retained');
  await accessibility(page, info);
}

// regression: numberlink-endpoint-labels-overflow-cells
test('storybook integration: numberlink-states labels fit narrow cells', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 844 });
  for (const story of ['dense-board', 'long-labels']) {
    await openBoard(page, `screens-games-numberlink-puzzle--${story}`);
    await capture(page, info, `${story}-narrow`);
    const overflowing = (await cellGeometry(page))
      .filter((cell) => !cell.labelFits)
      .map(
        (cell) =>
          `${cell.name} text=${JSON.stringify(cell.text)} ink=${JSON.stringify(cell.ink)} ring=${JSON.stringify(cell.ring)} border=${cell.border} font=${cell.fontSize}`
      );
    expect(overflowing).toEqual([]);
  }
});

test.use({
  video: { mode: 'retain-on-failure', size: { width: 1440, height: 1024 } },
  trace: 'retain-on-failure',
  hasTouch: true,
});

for (const width of [320, 768, 1440])
  test.describe(`${width} dark`, () => {
    const viewport = { width, height: width < 768 ? 844 : 1024 };
    test.use({ viewport });

    for (const story of ['dense-board', 'long-labels'])
      test(`storybook integration: numberlink-states ${story} ${width} dark`, async ({
        page,
      }, info) => {
        await fitsNarrowCells(page, info, story);
      });

    test(`storybook integration: numberlink-states disabled inspection ${width} dark`, async ({
      page,
    }, info) => {
      await inspectDisabledBoard(page, info);
    });

    test(`storybook integration: numberlink-states complete with native keyboard ${width} dark`, async ({
      page,
    }, info) => {
      await solveWithKeyboard(page, info);
    });

    test(`storybook integration: numberlink-states touch interruption ${width} dark`, async ({
      page,
    }, info) => {
      await interruptTouchPath(page, info);
    });
  });
