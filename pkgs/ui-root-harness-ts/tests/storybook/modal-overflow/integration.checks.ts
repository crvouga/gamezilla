import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

async function expectSignedInDialogFits(
  page: Page,
  frame: Locator,
  overflow: () => Promise<number>
) {
  await expect
    .poll(overflow, {
      message: JSON.stringify(
        await frame.evaluate((node) => ({
          viewport: { width: innerWidth, height: innerHeight },
          frameHeight: node.getBoundingClientRect().height,
          children: Array.from(
            node.querySelectorAll<HTMLElement>('[data-component]')
          ).map((child) => ({
            component: child.dataset['component'],
            height: child.getBoundingClientRect().height,
            scrollHeight: child.scrollHeight,
            clientHeight: child.clientHeight,
          })),
        }))
      ),
    })
    .toBeLessThanOrEqual(1);
  await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({
    ratio: 1,
  });
}

async function expectLongContentScrolls(
  page: Page,
  body: Locator,
  overflow: () => Promise<number>
) {
  await expect.poll(overflow).toBeGreaterThan(1);
  await body.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole('button', { name: 'Close' })).toBeInViewport({
    ratio: 1,
  });
}

// regression: modal-fixed-height-unnecessary-scrollbar
// regression: storybook-boolean-test-hooks
test('storybook integration: dialogs scroll only when content exceeds the viewport', async ({
  page,
}) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 640, height: 835 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    for (const story of ['signed-in', 'long-content']) {
      await page.goto(
        `/iframe.html?id=components-overlay-modal--${story}&viewMode=story`
      );
      await expect(page.locator('#storybook-root')).toHaveAttribute(
        'data-story-ready',
        'true'
      );
      await page.evaluate(() => document.fonts.ready);
      const frame = page.locator('[data-component="ModalContent"]');
      const body = frame.locator('[data-component="ScrollView"]');
      await expect(frame).toBeInViewport({ ratio: 1 });
      await expect(body).toBeVisible();
      await expect
        .poll(() =>
          frame.evaluate((node) => node.scrollHeight - node.clientHeight)
        )
        .toBeLessThanOrEqual(1);
      const overflow = () =>
        body.evaluate((node) => node.scrollHeight - node.clientHeight);
      if (story === 'signed-in')
        await expectSignedInDialogFits(page, frame, overflow);
      else await expectLongContentScrolls(page, body, overflow);
    }
  }
});
