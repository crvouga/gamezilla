import { expect, type Page, test } from '@playwright/test';

test.use({ trace: 'on', hasTouch: true });

async function openNarrowPlay(page: Page) {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(
    '/iframe.html?id=screens-game-sessions-stage--move-waiting&viewMode=story'
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
}

// Runs in the page: measures the latest move against its moves line and board.
function measureLatestMove(latest: Element) {
  const record = latest.closest('[data-testid="game-session-record"]');
  const stage = document.querySelector('[data-game-board]');
  if (!record || !stage) throw new Error('Missing the moves line or board');
  const line = record.getBoundingClientRect();
  const move = latest.getBoundingClientRect();
  let seen = line;
  let node = latest.parentElement;
  for (let depth = 0; depth < 1_000; depth++) {
    if (!node || node === record) break;
    if (getComputedStyle(node).overflowX !== 'visible')
      seen = node.getBoundingClientRect();
    node = node.parentElement;
  }
  const style = getComputedStyle(latest);
  const inset = (radius: string) =>
    2 +
    Math.min(
      Number.parseFloat(radius) || 0,
      Math.min(move.width, move.height) / 2
    ) *
      (1 - Math.SQRT1_2);
  const topLeft = inset(style.borderTopLeftRadius);
  const topRight = inset(style.borderTopRightRadius);
  const bottomLeft = inset(style.borderBottomLeftRadius);
  const bottomRight = inset(style.borderBottomRightRadius);
  const corners: [number, number][] = [
    [move.left + topLeft, move.top + topLeft],
    [move.right - topRight, move.top + topRight],
    [move.left + bottomLeft, move.bottom - bottomLeft],
    [move.right - bottomRight, move.bottom - bottomRight],
  ];
  return {
    lineBottom: line.bottom,
    lineRight: line.right,
    stageTop: stage.getBoundingClientRect().top,
    moveLeft: move.left,
    moveRight: move.right,
    seenLeft: seen.left,
    seenRight: seen.right,
    corners,
  };
}

// Runs in the page: reports each rounded corner of the latest move that something else paints over.
function uncoveredCorners(latest: Element, corners: [number, number][]) {
  return corners.flatMap(([x, y]) => {
    const hit = document.elementFromPoint(x, y);
    if (hit !== null && latest.contains(hit)) return [];
    return [
      `${x},${y}: ${hit === null ? 'nothing' : hit.outerHTML.slice(0, 200)}`,
    ];
  });
}

// regression: game-frame-move-strip-under-chevron
test('storybook integration: game frame 320 keeps its latest move whole on the line over the board', async ({
  page,
}) => {
  await openNarrowPlay(page);
  await expect(
    page.locator('[data-component="GameSessionPinned"]')
  ).toHaveCount(0);
  const moves = page
    .getByTestId('game-session-record')
    .locator('[data-testid^="game-session-review-move-"]');
  expect(await moves.count()).toBeGreaterThan(0);
  const latest = moves.last();
  const edges = await latest.evaluate(measureLatestMove);
  const covered = await latest.evaluate(uncoveredCorners, edges.corners);
  expect(edges.lineBottom).toBeLessThanOrEqual(edges.stageTop);
  expect(edges.moveLeft).toBeGreaterThanOrEqual(edges.seenLeft);
  expect(edges.moveRight).toBeLessThanOrEqual(edges.seenRight);
  expect(covered).toEqual([]);
  expect(edges.lineRight).toBeLessThanOrEqual(320);
});
