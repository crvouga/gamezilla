// @io-wall-ok timers
import type { Page } from '@playwright/test';
import { test } from '../../storybook/browser-test';

const PAGE =
  '<!doctype html><style>p{height:100px;margin:0;background:green}</style><button>Act</button><main><p>Kept</p></main>';

async function open(page: Page): Promise<void> {
  await page.route('http://layout.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: PAGE })
  );
  await page.goto('http://layout.test/');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
}

async function pushContentDown(page: Page, delayMs = 0): Promise<void> {
  await page.evaluate(
    (delay) =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          const pushed = document.createElement('div');
          pushed.style.height = '300px';
          document.querySelector('main')?.prepend(pushed);
          resolve();
        }, delay);
      }),
    delayMs
  );
}

test('a page that stays still passes', async ({ page }) => {
  await open(page);
});

test('a page that moves on its own fails', async ({ page }) => {
  await open(page);
  await pushContentDown(page);
});

test('a page that moves long after a tap fails', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Act' }).click();
  await pushContentDown(page, 700);
});

test('a page that moves and then closes fails', async ({ page }) => {
  await open(page);
  await pushContentDown(page);
  await page.close();
});

test('a page in a context the test opened itself fails', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page);
  await pushContentDown(page);
  await context.close();
});
