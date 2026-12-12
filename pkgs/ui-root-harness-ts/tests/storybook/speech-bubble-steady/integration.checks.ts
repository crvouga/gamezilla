import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

const ONE_LINE = 'Your move.';
const FULL =
  'That move would leave your pawn on h5 hanging: it can be captured without a recapture, and the knight behind it falls next.';

async function openCoachWords(
  page: Page,
  story: string,
  width: number
): Promise<Locator> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/iframe.html?id=${story}&viewMode=story`);
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
  return page
    .locator('[data-component="SpeechBubble"]')
    .first()
    .locator('p[role="status"]');
}

function firstLine(words: Locator, text: string) {
  return words.evaluate((element, next) => {
    element.textContent = next;
    const container = element.closest('[data-component="SpeechBubble"]');
    if (container === null) return null;
    return {
      top:
        element.getBoundingClientRect().top -
        container.getBoundingClientRect().top,
      lines: Math.round(
        element.getBoundingClientRect().height /
          Number.parseFloat(getComputedStyle(element).lineHeight)
      ),
    };
  }, text);
}

for (const width of [390, 1280]) {
  test(`storybook integration: the coach's first line stays put as its message gains lines at ${width}`, async ({
    page,
  }) => {
    const words = await openCoachWords(
      page,
      'screens-games-chess-coach--quiet',
      width
    );
    const short = await firstLine(words, ONE_LINE);
    const long = await firstLine(words, FULL);
    expect(short?.lines).toBe(1);
    expect(long?.lines).toBeGreaterThan(1);
    expect(long?.top).toBe(short?.top);
  });

  test(`storybook integration: the coach's first line stays put when it starts naming a move at ${width}`, async ({
    page,
  }) => {
    const quiet = await firstLine(
      await openCoachWords(page, 'screens-games-chess-coach--quiet', width),
      ONE_LINE
    );
    const graded = await firstLine(
      await openCoachWords(page, 'screens-games-chess-coach--praise', width),
      ONE_LINE
    );
    await expect(
      page.locator('[data-component="CoachLine"]').getByText(/ · /).first()
    ).toBeVisible();
    expect(graded?.top).toBe(quiet?.top);
  });
}
