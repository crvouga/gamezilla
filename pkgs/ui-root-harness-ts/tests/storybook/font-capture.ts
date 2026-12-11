import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../storybook/browser-test';
import { fontHandshake, fontViewport } from './font-handshake';

async function routeFonts(page: Page, held: boolean) {
  const release = Promise.withResolvers<undefined>();
  const requested = Promise.withResolvers<undefined>();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (/\.woff2?$/.test(url.pathname) && held) {
      requested.resolve(undefined);
      await release.promise;
    }
    if (!held && /\/iframe-[^/]+\.js$/.test(url.pathname)) {
      const response = await route.fetch();
      return route.fulfill({
        response,
        body:
          'await Promise.all(["600 16px \\"Fredoka Variable\\"","400 16px \\"Nunito Sans Variable\\"","600 16px \\"Nunito Sans Variable\\"","700 16px \\"Nunito Sans Variable\\""].map(f=>document.fonts.load(f)));\n' +
          (await response.text()),
      });
    }
    return route.continue();
  });
  return { release: release.resolve, requested: requested.promise };
}

export async function captureFontSchedule(
  page: Page,
  options: { story: string; held: boolean; width: number },
  info: TestInfo
) {
  const { story, held, width } = options;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const gate = await routeFonts(page, held);
  const { boundary } = await fontHandshake(page);
  await page.setViewportSize({ width, height: 844 });
  try {
    await page.goto(
      `/iframe.html?id=screens-games-word-tiles-${story}&viewMode=story`,
      { waitUntil: 'commit' }
    );
    const reached = await boundary;
    let pending: { ready: boolean; focusCount: number } | undefined;
    if (held) {
      await gate.requested;
      pending = await page.evaluate(() => ({
        ready:
          document
            .querySelector('#storybook-root')
            ?.getAttribute('data-story-ready') === 'true',
        focusCount: Number(
          document.documentElement.dataset['fontTestFocus'] ?? 0
        ),
      }));
      gate.release(undefined);
    }
    await page.waitForFunction(
      () =>
        document
          .querySelector('#storybook-root')
          ?.getAttribute('data-story-ready') === 'true'
    );
    await page.evaluate(() => document.fonts.ready);
    expect(errors).toEqual([]);
    const state = await fontViewport(page);
    const png = await page.locator('#storybook-root').screenshot({
      animations: 'disabled',
      path: info.outputPath(held ? 'held-font.png' : 'ready-font.png'),
    });
    await info.attach(held ? 'held-font' : 'ready-font', {
      body: png,
      contentType: 'image/png',
    });
    return { state, png, reached, pending };
  } finally {
    gate.release(undefined);
    await page.close();
  }
}
