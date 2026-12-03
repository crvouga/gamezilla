// @io-wall-ok timers
import { expect, type Page, type TestInfo } from '@playwright/test';
import { captureBoard, openBoard } from './capture';

async function observeDrop(page: Page) {
  await page.evaluate(() => {
    const root = document.querySelector('#storybook-root');
    if (!root) throw new Error('Missing canvas');
    const samples: {
      time: number;
      top: number;
      animations: string[];
    }[] = [];
    let start: number | undefined;
    const frame = (time: number) => {
      const disc = root.querySelector('[data-cell="1"] > span');
      if (disc?.closest('[data-disc="1"]')) {
        start ??= time;
        samples.push({
          time,
          top: disc.getBoundingClientRect().top,
          animations: disc
            .getAnimations()
            .map((animation) =>
              animation instanceof CSSAnimation
                ? animation.animationName
                : animation.constructor.name
            ),
        });
      }
      if (start === undefined || time - start < 600)
        requestAnimationFrame(frame);
      else root.setAttribute('data-drop-motion', JSON.stringify(samples));
    };
    requestAnimationFrame(frame);
  });
}

export async function captureMotion(
  page: Page,
  info: TestInfo,
  reduced: boolean
) {
  await page.emulateMedia({
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  await openBoard(page, 'drop-a-disc', 'system');
  await expect(page.locator('[data-reduced-motion]')).toHaveCount(0);
  await observeDrop(page);
  await page.getByTestId('game-session-board-column-2').click();
  const disc = page.getByTestId('game-session-board-cell-1').locator('span');
  await expect(page.getByTestId('game-session-board-cell-1')).toHaveAttribute(
    'data-disc',
    '1'
  );
  if (reduced) {
    await expect(disc).toHaveCSS('animation-name', 'none');
    expect(await disc.evaluate((node) => node.getAnimations().length)).toBe(0);
  } else {
    await expect(page.locator('#storybook-root')).toHaveAttribute(
      'data-drop-motion',
      /.+/
    );
    const samples = JSON.parse(
      (await page
        .locator('#storybook-root')
        .getAttribute('data-drop-motion')) ?? '[]'
    ) as { time: number; top: number; animations: string[] }[];
    await info.attach('normal-motion-frames', {
      body: JSON.stringify(samples),
      contentType: 'application/json',
    });
    expect(samples.some((sample) => sample.animations.length > 0)).toBe(true);
    expect(samples.at(-1)?.top).toBeGreaterThan(samples[0]?.top ?? 0);
  }
  await captureBoard(
    page,
    info,
    reduced ? 'reduced-motion-drop' : 'normal-motion-drop'
  );
}
