import { expect, test } from '../../../storybook/browser-test';

const ONE_LINE = 'Your move.';
const FULL =
  'That move would leave your pawn on h5 hanging: it can be captured without a recapture, and the knight behind it falls next.';

for (const width of [390, 1280])
  test(`storybook integration: the coach's first line stays put as its message gains lines at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(
      '/iframe.html?id=screens-games-chess-coach--quiet&viewMode=story'
    );
    await expect(page.locator('#storybook-root')).toHaveAttribute(
      'data-story-ready',
      'true'
    );
    await page.evaluate(() => document.fonts.ready);
    const bubble = page.locator('[data-component="SpeechBubble"]').first();
    const words = bubble.locator('p[role="status"]');
    const firstLineTop = (text: string) =>
      words.evaluate((element, next) => {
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
    const short = await firstLineTop(ONE_LINE);
    const long = await firstLineTop(FULL);
    expect(short?.lines).toBe(1);
    expect(long?.lines).toBeGreaterThan(1);
    expect(long?.top).toBe(short?.top);
  });
