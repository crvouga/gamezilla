import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';

async function activate(page: Page, id: string) {
  const target = page.getByTestId(`game-session-board-${id}`);
  if (page.viewportSize()?.width === 390) await target.tap();
  else await target.click();
}

async function attachScreenshot(page: Page, info: TestInfo, name: string) {
  await info.attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
}

async function previewWithPointer(page: Page, info: TestInfo) {
  await page.getByTestId('game-session-board-coordinates').press('Enter');
  await activate(page, 'mode-h');
  await activate(page, 'action-d4h');
  const anchor = page.getByTestId('game-session-board-action-d4h');
  await expect(anchor).toHaveAttribute('data-preview-edge-top', 'true');
  await expect(anchor).toHaveAttribute('data-edge-top', 'false');
  await expect(
    page.getByTestId('game-session-board-wall-commit')
  ).toBeEnabled();
  await attachScreenshot(page, info, 'native-horizontal-preview');
  await activate(page, 'mode-v');
  await expect(
    page.getByTestId('game-session-board-action-d4v')
  ).toHaveAttribute('data-preview-edge-right', 'true');
  await attachScreenshot(page, info, 'native-vertical-preview');
  await activate(page, 'wall-cancel');
  await expect(page.getByTestId('game-session-board-wall-commit')).toHaveCount(
    0
  );
}

async function previewWithKeyboard(page: Page, info: TestInfo) {
  const keyboardAnchor = page.getByTestId('game-session-board-action-d4v');
  await keyboardAnchor.focus();
  await keyboardAnchor.press('ArrowRight');
  const next = page.getByTestId('game-session-board-action-e4v');
  await expect(next).toBeFocused();
  await next.press('Enter');
  await expect(next).toHaveAttribute('data-preview-edge-right', 'true');
  await attachScreenshot(page, info, 'native-keyboard-preview');
  const cancel = page.getByTestId('game-session-board-wall-cancel');
  await cancel.focus();
  await cancel.press('Enter');
  await expect(page.getByTestId('game-session-board-wall-commit')).toHaveCount(
    0
  );
  await expect(next).toHaveAttribute('data-edge-right', 'false');
  await expect(page.getByTestId('game-session-board-mode-v')).toBeFocused();
  await attachScreenshot(page, info, 'native-cancelled');
  return next;
}

async function dismissWithEscape(page: Page, next: Locator) {
  await next.focus();
  await next.press('Enter');
  await expect(
    page.getByTestId('game-session-board-wall-commit')
  ).toBeEnabled();
  await next.press('Escape');
  await expect(page.getByTestId('game-session-board-wall-commit')).toHaveCount(
    0
  );
  await expect(next).toHaveAttribute('data-preview-edge-right', 'false');
  await expect(next).toBeFocused();
}

export async function exerciseQuoridorNativeInput(page: Page, info: TestInfo) {
  await previewWithPointer(page, info);
  const next = await previewWithKeyboard(page, info);
  await dismissWithEscape(page, next);
  const metrics: unknown = await page.evaluate(() => {
    const value: unknown = Reflect.get(window, 'quoridorMetrics');
    return value;
  });
  await info.attach('native-input-metrics', {
    body: JSON.stringify(metrics),
    contentType: 'application/json',
  });
}
