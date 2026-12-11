import type { Locator, Page } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';

export async function pressRefusedCard(
  page: Page,
  card: Locator,
  touch: boolean
) {
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('aria-disabled', 'true');
  await card.scrollIntoViewIfNeeded();
  const point = await card.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const hit = element.ownerDocument.elementFromPoint(x, y);
    if (hit === null || !element.contains(hit))
      throw new Error('The refused card is not the pointer hit target');
    return { x, y };
  });
  if (touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}
