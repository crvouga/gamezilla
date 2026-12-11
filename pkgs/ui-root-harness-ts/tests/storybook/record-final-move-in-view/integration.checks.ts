import { expect, test } from '../../../storybook/browser-test';

test.use({
  video: 'retain-on-failure',
  trace: 'retain-on-failure',
  viewport: { width: 1440, height: 844 },
});

// regression: record-final-move-scrolled-out-of-view
test('storybook integration: a move table that shrinks after mount keeps its current move in view', async ({
  page,
}, info) => {
  await page.goto(
    '/iframe.html?id=games-shared-gamemovelist--states&viewMode=story'
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  const table = page.locator('[data-layout="table"]', {
    has: page.locator('ol[aria-label="Latest moves"]'),
  });
  await expect(table).toBeVisible();
  const place = () =>
    table.evaluate((node) => {
      const buttons = [...node.querySelectorAll('button')];
      const marked = node.querySelector('[aria-current="step"]');
      if (!marked) return 'no current move';
      if (marked !== buttons.at(-1)) return 'current is not the last move';
      const box = node.getBoundingClientRect();
      const move = marked.getBoundingClientRect();
      return move.top >= box.top - 1 && move.bottom <= box.bottom + 1
        ? 'in view'
        : `out of view (${String(Math.round(move.bottom - box.bottom))}px below)`;
    });
  await expect.poll(place).toBe('in view');
  await table.evaluate((node) => {
    const given = node.getBoundingClientRect().height;
    node.style.maxHeight = '80px';
    node.style.marginBottom = `${String(given - node.getBoundingClientRect().height)}px`;
  });
  await expect.poll(place, { timeout: 3000 }).toBe('in view');
  await info.attach('table-after-shrink', {
    body: JSON.stringify(
      await table.evaluate((node) => ({
        height: node.getBoundingClientRect().height,
        scrollTop: node.scrollTop,
        scrollHeight: node.scrollHeight,
      })),
      null,
      2
    ),
    contentType: 'application/json',
  });
});
