import { expect, test } from '../../../storybook/browser-test';
import { capture, counts, openSokoban } from '../sokoban-overhaul/evidence';

const viewport = { width: 1440, height: 900 };
test.use({
  hasTouch: true,
  viewport,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

test('storybook integration: Sokoban wide touch board keeps full crate targets and sends one move per tap', async ({
  page,
}, info) => {
  await openSokoban(page, 'puzzle--fresh');
  const right = page.getByRole('button', { name: /^Push .*crate/ }).last();
  const box = await right.boundingBox();
  if (!box) throw new Error('Movement control is missing');
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await right.tap();
  await counts(page, 1, 1);
  await right.tap();
  await counts(page, 2, 2);
  await capture(page, info, 'wide-touch');
});

test('storybook integration: Sokoban menu art matches the playing surface', async ({
  page,
}) => {
  const symbol = async (part: string) =>
    page
      .locator(`[data-warehouse="${part}"]`)
      .first()
      .evaluate((element) => [
        element.outerHTML,
        ...Array.from(element.children, (child) => {
          const paint = getComputedStyle(child);
          return [paint.fill, paint.stroke, paint.fillOpacity, paint.display];
        }),
      ]);
  await openSokoban(page, 'puzzle--fresh');
  const cargo = await symbol('freight');
  const goal = await symbol('dock');
  await page.goto(
    '/iframe.html?id=games-shared-game-tile--sokoban&viewMode=story'
  );
  expect(await symbol('freight')).toEqual(cargo);
  expect(await symbol('dock')).toEqual(goal);
});
