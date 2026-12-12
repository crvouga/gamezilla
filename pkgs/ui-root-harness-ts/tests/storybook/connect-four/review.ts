import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import {
  captureBoard,
  measureDrop,
  openBoard,
  touchSpectatorColumn,
} from './capture';
import { captureMixedInput } from './mixed-input';
import { finishTiming, startTiming } from './timing';

async function measureDrops(page: Page, info: TestInfo, cpuRate: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  await startTiming(page);
  const samples: Awaited<ReturnType<typeof measureDrop>>[] = [];
  for (const column of [1, 2, 3, 5, 6, 7]) {
    samples.push(
      await measureDrop(
        page,
        column,
        column % 3 === 0 ? 'touch' : column % 3 === 1 ? 'keyboard' : 'click'
      )
    );
  }
  await page.getByTestId('game-session-board-column-4').tap();
  await expect(page.getByTestId('game-session-board-cell-17')).toHaveAttribute(
    'data-disc',
    '1'
  );
  const longTasks = await finishTiming(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await captureBoard(page, info, 'touch-drop');
  await info.attach('performance', {
    body: JSON.stringify(
      {
        cpuRate,
        samples,
        longTasks,
        metric:
          'pointer release or keyboard click capture to next requestAnimationFrame with updated board (ms)',
        limitation:
          'Synthetic CPU throttle during the seven measured drops only; no physical-device or compositor presentation claim.',
      },
      null,
      2
    ),
    contentType: 'application/json',
  });
}

async function recoverFullColumn(page: Page, info: TestInfo) {
  await openBoard(page, 'full-column');
  await captureBoard(page, info, 'full-column-keyboard-recovery');
  const recovered = await page
    .getByTestId('game-session-board')
    .getAttribute('data-cells');
  await page.getByTestId('game-session-board-column-1').press('Enter');
  await expect(page.getByTestId('game-session-board')).toHaveAttribute(
    'data-cells',
    recovered ?? ''
  );
  await captureBoard(page, info, 'full-column-refused');
}

async function captureOutcomes(page: Page, info: TestInfo) {
  await openBoard(page, 'connect-four-to-win');
  await captureBoard(page, info, 'winning-drop');
  await openBoard(page, 'watching');
  const board = page.getByTestId('game-session-board');
  const cells = await board.getAttribute('data-cells');
  await touchSpectatorColumn(page);
  await expect(board).toHaveAttribute('data-cells', cells ?? '');
  await captureBoard(page, info, 'spectator');
  await openBoard(page, 'full-board-draw');
  await captureBoard(page, info, 'draw');
}

export function defineReview(width: number) {
  test(`storybook integration: connect-four mixed input ${width} dark`, async ({
    page,
  }, info) => {
    await captureMixedInput(page, info);
  });
  test(`storybook integration: connect-four review ${width} dark`, async ({
    page,
  }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openBoard(page, 'drop-a-disc');
    await captureBoard(page, info, 'two-disc-drop');
    await measureDrops(page, info, width < 768 ? 4 : 1);
    await recoverFullColumn(page, info);
    await captureOutcomes(page, info);
    expect(errors).toEqual([]);
  });

  for (const state of ['opening', 'waiting-for-opponent', 'lost']) {
    test(`storybook integration: connect-four ${state} ${width} dark`, async ({
      page,
    }, info) => {
      await openBoard(page, state);
      await captureBoard(page, info, state);
    });
  }
}
