// @io-wall-ok — Playwright owns the browser for these literal board regressions.
import { test } from '@playwright/test';
import { expectQuoridorStoryPasses } from '../quoridor-overhaul/evidence';

// regression: quoridor-pawn-ink-vanishes-in-dark-theme
test('storybook integration: quoridor overhaul regression, every Hill pawn is readable on sand in the dark theme', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The story's play asserts each pawn's ink is at least 4.5:1 on its square.
  await expectQuoridorStoryPasses(
    page,
    'screens-games-quoridor-hill--opening',
    'dark'
  );
});

// regression: quoridor-tablet-board-undersized
test('storybook integration: quoridor overhaul regression, the tablet board is centred and uses its column', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  // The story's play asserts a centred board at least 440px wide.
  await expectQuoridorStoryPasses(
    page,
    'screens-games-quoridor-classic--opening',
    'light'
  );
});

// regression: quoridor-short-desktop-board-floor
test('storybook integration: quoridor overhaul regression, a short desktop window keeps the height-bounded board at its phone measure', async ({
  page,
}) => {
  // The literal failing capture: 1440 wide at the screenshot height. During
  // play the frame bounds the board by the window's height (about 364px
  // here); the story's play asserts that floor, and 440px once it is tall.
  await page.setViewportSize({ width: 1440, height: 844 });
  await expectQuoridorStoryPasses(
    page,
    'screens-games-quoridor-hill--precise-wall-preview',
    'light'
  );
});
