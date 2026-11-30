import { expect, test } from '@playwright/test';
import { captureBoard, openBoard } from '../capture';
import { boardContext } from '../matrix';

test.use(boardContext(390));

// regression: connect-four-390-inset-narrowed
// At 390px the page lost its edge to a narrow inset that bought the board
// nothing. A phone's game is now one fixed view: the board takes the frame's
// whole width, never a gutter's worth short of it, so reaching into the page
// edge always buys the board room. The words around it keep a gutter: the
// meta line over the board (the game, then its facts) is centred on the
// stage as the commands under it are, and none of it is cut off. How far
// each sits from the edge is the design's to choose.
test('storybook integration: connect-four 390px gives the board the whole width and keeps one page edge', async ({
  page,
}, info) => {
  await openBoard(page, 'drop-a-disc');
  const edges = await page.evaluate(() => {
    const rect = (selector: string) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return box ? { left: box.left, right: box.right } : null;
    };
    const board = rect('[data-testid="game-session-board"]');
    const commands = rect(
      '[data-game-slot="controls"] [data-component="GameActionBar"]'
    );
    const heading = document.querySelector('[data-component="GameHeading"]');
    if (!heading) return { board, commands, meta: null };
    const style = getComputedStyle(heading);
    const box = heading.getBoundingClientRect();
    const title = heading.querySelector('[data-component="GameHeadingTitle"]');
    const parts = [
      ...heading.querySelectorAll(
        '[data-component="GameHeadingTitle"] h1, [data-component="GameHeadingTitle"] h2, [data-component="GameFact"]'
      ),
    ];
    const visible = parts.filter(
      (part) =>
        !title?.contains(part) || getComputedStyle(title).clipPath === 'none'
    );
    const clipped = visible
      .filter((part) => part.scrollWidth > part.clientWidth + 1)
      .map((part) => part.textContent);
    const rects = visible.map((part) => part.getBoundingClientRect());
    return {
      board,
      commands,
      meta: {
        words: parts.map((part) => part.textContent.trim()),
        gutter: {
          left: box.left + Number.parseFloat(style.paddingLeft),
          right: box.right - Number.parseFloat(style.paddingRight),
        },
        left: Math.min(...rects.map((part) => part.left)),
        right: Math.max(...rects.map((part) => part.right)),
        clipped,
        overflow: heading.scrollWidth - heading.clientWidth,
      },
    };
  });
  await info.attach('page-edges-390', {
    body: JSON.stringify(edges, null, 2),
    contentType: 'application/json',
  });
  await captureBoard(page, info, 'page-edges-390');
  expect(edges.board).toEqual({ left: 0, right: 390 });
  expect(edges.commands).not.toBeNull();
  expect(edges.meta).not.toBeNull();
  const { commands, meta } = edges;
  if (!commands || !meta) return;
  // The meta line names the game, then its facts, on one line.
  expect(meta.words[0]).toBe('Connect Four');
  expect(meta.words.length).toBeGreaterThan(1);
  // The meta line keeps off the screen's edges.
  expect(meta.gutter.left).toBeGreaterThanOrEqual(12);
  expect(390 - meta.gutter.right).toBeGreaterThanOrEqual(12);
  // Centred as the commands are, so on the stage.
  expect(
    Math.abs(
      (meta.left + meta.right) / 2 - (commands.left + commands.right) / 2
    )
  ).toBeLessThanOrEqual(1);
  // Nothing cut off at 390px.
  expect(meta.left).toBeGreaterThanOrEqual(meta.gutter.left);
  expect(meta.right).toBeLessThanOrEqual(meta.gutter.right);
  expect(meta.clipped).toEqual([]);
  expect(meta.overflow).toBeLessThanOrEqual(0);
});
