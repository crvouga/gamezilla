import { expect, test } from '../../../storybook/browser-test';
import {
  auditAccessibility,
  observeInput,
  recordEvidence,
} from '../word-tiles/evidence';
import { retainEvidence } from '../word-tiles/retained-evidence';

test.use({
  video: 'retain-on-failure',
  trace: 'retain-on-failure',
  viewport: { width: 320, height: 740 },
});
test.beforeEach(async ({ page }) => observeInput(page));
test.afterEach(async ({ page }, info) => recordEvidence(page, info));

// regression: word-tiles-blank-context-missing-story
test('storybook integration: word-tiles blank context exposes its production states', async ({
  page,
}, info) => {
  for (const [story, range] of [
    ['centre', 'e7 to k9'],
    ['top-left', 'a1 to g3'],
    ['bottom-right-long-summary', 'i13 to o15'],
  ]) {
    await page.goto(
      `/iframe.html?id=games-word-tiles-blank-context--${story}&viewMode=story`
    );
    await expect(page.locator('#storybook-root')).toHaveAttribute(
      'data-story-ready',
      'true'
    );
    await expect(page.getByText(`Nearby squares: ${range}`)).toBeVisible();
    await expect(
      page.locator('#storybook-root').getByRole('button')
    ).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await retainEvidence(info, `${story}-dark.png`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
    await auditAccessibility(page, info);
  }
});
