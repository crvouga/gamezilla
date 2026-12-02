import { expect, type Page, type TestInfo } from '@playwright/test';
import {
  walking,
  withPushAndUndo,
} from '../../../storybook/sokoban-timed-input';
import { contrast } from './contrast';
import { accessibility, capture, counts, openSokoban } from './evidence';
import { measureSokoban } from './responsiveness';

async function controlTops(page: Page) {
  const pad = page.getByTestId('sokoban-move-up');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  const top = (element: Element) =>
    Math.round(element.getBoundingClientRect().top + window.scrollY);
  return { pad: await pad.evaluate(top), undo: await undo.evaluate(top) };
}

async function layoutProbe(page: Page, state: string) {
  const rows = await page.evaluate(() =>
    [
      '[data-component="GameActions"]',
      '[data-component="PadPlayfield"]',
      '[data-playfield-slot="board"]',
      '[data-playfield-slot="controls"]',
      '[data-game-board]',
      '[data-component="GameBoardStage"]',
      '[data-game-information]',
      '[data-component="GameResultOverlay"]',
    ].flatMap((selector) =>
      [...document.querySelectorAll(selector)].map((element) => {
        const box = element.getBoundingClientRect();
        return {
          selector,
          y: Math.round(box.top + window.scrollY),
          h: Math.round(box.height),
          kids: [...element.children].map((child) => {
            const inner = child.getBoundingClientRect();
            return `${child.getAttribute('data-testid') ?? child.getAttribute('data-component') ?? child.localName}:${Math.round(inner.top + window.scrollY)}+${Math.round(inner.height)}x${Math.round(inner.width)}`;
          }),
        };
      })
    )
  );
  process.stdout.write(`SOKOBAN_LAYOUT ${state} ${JSON.stringify(rows)}\n`);
}

export async function solveAndRecover(
  page: Page,
  info: TestInfo,
  viewport: { width: number; height: number }
) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openSokoban(page, 'puzzle--fresh');
  await capture(page, info, 'fresh');
  await accessibility(page, info, 'fresh');
  await contrast(page, info, 'fresh');
  const resting = await controlTops(page);
  await layoutProbe(page, 'resting');
  const board = page.getByTestId('sokoban-board');
  await board.focus();
  await board.press('ArrowLeft');
  await expect(page.getByTestId('sokoban-refusal')).toBeVisible();
  await counts(page, 0, 0);
  expect(await controlTops(page)).toEqual(resting);
  await capture(page, info, 'blocked');
  await accessibility(page, info, 'blocked');
  await contrast(page, info, 'blocked');
  await board.press('ArrowRight');
  await board.press('d');
  await counts(page, 2, 2);
  await capture(page, info, 'first-crate-on-goal');
  const rate = viewport.width === 390 ? 4 : 1;
  await measureSokoban(page, info, rate);
  await measureSokoban(page, info, rate, {
    step: walking(22),
    name: 'responsiveness-pass-2',
  });
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await counts(page, 0, 0);
  await board.focus();
  await board.press('ArrowRight');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await counts(page, 0, 0);
  await expect(page.getByTestId('sokoban-refusal')).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await counts(page, 1, 1);
  await board.focus();
  for (const key of ['d', 'a', 'a', 'w', 'd', 'd']) await board.press(key);
  await counts(page, 7, 4);
  await expect(page.getByTestId('sokoban-solved')).toHaveText(
    'All crates are on goals'
  );
  await layoutProbe(page, 'solved');
  expect(await controlTops(page)).toEqual(resting);
  await expect(page.getByTestId('sokoban-move-down')).toBeInViewport({
    ratio: 1,
  });
  const onward = page.getByTestId('content-open-progress');
  await expect(onward).toHaveAttribute('data-complete', 'true');
  await expect(onward).toBeInViewport({ ratio: 1 });
  for (const name of ['Undo', 'Redo', 'Restart'])
    await expect(
      page.getByRole('button', { name, exact: true })
    ).toBeInViewport({
      ratio: 1,
    });
  await capture(page, info, 'solved');
  await accessibility(page, info, 'solved');
  await contrast(page, info, 'solved');
  await onward.click();
  const next = page.getByTestId('content-next-puzzle');
  await expect(next).toBeInViewport({ ratio: 1 });
  await capture(page, info, 'solved-progress');
  const opened = page.getByTestId('story-way-on-opened');
  await next.click();
  await expect(opened).toHaveText('Lift');
  await page
    .getByRole('button', { name: 'Pack overview', exact: true })
    .click();
  await expect(opened).toHaveText('Pack overview');
  await page.getByTestId('content-return-board').click();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await counts(page, 0, 0);
  await expect(page.getByTestId('sokoban-solved')).toHaveCount(0);
  await capture(page, info, 'restarted');
  await accessibility(page, info, 'restarted');
  await contrast(page, info, 'restarted');
  await withPushAndUndo(page, (step) =>
    measureSokoban(page, info, rate, { step, name: 'responsiveness-push-undo' })
  );
  expect(errors).toEqual([]);
}
