import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

const STORIES = [
  'screens-space-device-control--guest-host-offline',
  'screens-space-device-control--host-returns',
  'screens-space-device-control--guest-mirror-host-offline',
];

async function openSpace(page: Page, story: string, width: number) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.goto(`/iframe.html?id=${story}&viewMode=story`);
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
}

for (const story of STORIES)
  test(`storybook integration: ${story} keeps the page heading below the session notice on a phone`, async ({
    page,
  }) => {
    await openSpace(page, story, 390);
    const notice = page.locator('[data-component="SpaceSessionNotice"]');
    const heading = page
      .locator('main[data-space-row="stage"]')
      .getByRole('heading')
      .first();
    await expect(notice).toBeVisible();
    await expect(heading).toBeVisible();
    const noticeBox = await notice.boundingBox();
    const headingBox = await heading.boundingBox();
    expect(noticeBox).not.toBeNull();
    expect(headingBox).not.toBeNull();
    expect(noticeBox?.y ?? 0).toBeLessThan(headingBox?.y ?? 0);
    expect((noticeBox?.y ?? 0) + (noticeBox?.height ?? 0)).toBeLessThanOrEqual(
      headingBox?.y ?? 0
    );
  });

test('storybook integration: a wide space keeps its session notice off the page flow', async ({
  page,
}) => {
  await openSpace(
    page,
    'screens-space-device-control--guest-host-offline',
    1440
  );
  await expect(
    page.locator('[data-component="SpaceSessionNotice"]')
  ).toBeVisible();
  await expect(page.locator('[data-component="ToastStackReserve"]')).toHaveCSS(
    'display',
    'none'
  );
});
