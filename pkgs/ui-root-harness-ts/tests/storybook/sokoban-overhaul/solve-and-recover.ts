import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';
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

type ControlTops = Awaited<ReturnType<typeof controlTops>>;

async function refuseBlockedMove(
  page: Page,
  info: TestInfo,
  board: Locator,
  resting: ControlTops
) {
  await board.focus();
  await board.press('ArrowLeft');
  await expect(page.getByTestId('sokoban-refusal')).toBeVisible();
  await counts(page, 0, 0);
  expect(await controlTops(page)).toEqual(resting);
  await capture(page, info, 'blocked');
  await accessibility(page, info, 'blocked');
  await contrast(page, info, 'blocked');
}

async function restartAndUndoRedo(page: Page, board: Locator) {
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await counts(page, 0, 0);
  await board.focus();
  await board.press('ArrowRight');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await counts(page, 0, 0);
  await expect(page.getByTestId('sokoban-refusal')).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await counts(page, 1, 1);
}

async function solveBoard(page: Page, board: Locator, resting: ControlTops) {
  await board.focus();
  for (const key of ['d', 'a', 'a', 'w', 'd', 'd']) await board.press(key);
  await counts(page, 7, 4);
  await expect(page.getByTestId('sokoban-solved')).toHaveText(
    'All crates are on goals'
  );
  const padTop = await page
    .getByTestId('sokoban-move-up')
    .evaluate((element) =>
      Math.round(element.getBoundingClientRect().top + window.scrollY)
    );
  expect(padTop).toBe(resting.pad);
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true })
  ).toHaveCount(0);
  await expect(page.getByTestId('sokoban-move-down')).toBeInViewport({
    ratio: 1,
  });
}

async function continueAfterSolve(
  page: Page,
  info: TestInfo,
  viewport: { width: number; height: number }
) {
  await expect(page.getByTestId('puzzle-solved-title')).toBeVisible();
  const onward = page.getByTestId('content-open-progress');
  await expect(onward).toHaveAttribute('data-complete', 'true');
  await expect(onward).toBeInViewport({ ratio: 1 });
  await capture(page, info, 'solved');
  await accessibility(page, info, 'solved');
  await contrast(page, info, 'solved');
  await page.getByTestId('game-result-close').click();
  await expect(onward).toBeInViewport({ ratio: 1 });
  const tops: number[] = [];
  for (const name of ['Undo', 'Redo', 'Restart']) {
    const button = page.getByRole('button', { name, exact: true });
    await expect(button).toBeInViewport({
      ratio: 1,
    });
    tops.push(
      await button.evaluate((element) =>
        Math.round(element.getBoundingClientRect().top + window.scrollY)
      )
    );
  }
  if (viewport.width < 880) {
    expect(tops.every((value) => value === tops[0])).toBe(true);
  }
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
  const board = page.getByTestId('sokoban-board');
  await refuseBlockedMove(page, info, board, resting);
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
  await restartAndUndoRedo(page, board);
  await solveBoard(page, board, resting);
  await continueAfterSolve(page, info, viewport);
  await withPushAndUndo(page, (step) =>
    measureSokoban(page, info, rate, { step, name: 'responsiveness-push-undo' })
  );
  expect(errors).toEqual([]);
}
