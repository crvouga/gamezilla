import type { Page } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';

async function open(
  page: Page,
  story: string,
  viewport: { width: number; height: number }
) {
  await page.setViewportSize(viewport);
  await page.goto(`/iframe.html?id=${story}&viewMode=story`);
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
}

function measureSokobanTools(radios: Element[]) {
  return radios.map((radio) => {
    const target = radio.getBoundingClientRect();
    const label = radio.lastElementChild;
    if (label === null) throw new Error('A tool has no visible name');
    const range = document.createRange();
    range.selectNodeContents(label);
    const lines = Array.from(range.getClientRects());
    return {
      label: label.textContent,
      height: target.height,
      top: target.top,
      firstLineTop: lines[0]?.top ?? null,
      visible:
        lines.length > 0 &&
        lines.every(
          (line) =>
            line.left >= target.left &&
            line.right <= target.right &&
            line.top >= target.top &&
            line.bottom <= target.bottom
        ),
      fits:
        label.scrollWidth <= label.clientWidth + 1 &&
        label.scrollHeight <= label.clientHeight + 1,
    };
  });
}

async function expectEndpointsInside(
  page: Page,
  state: string,
  viewport: { width: number; height: number }
) {
  await open(page, `screens-games-numberlink-editor--${state}`, viewport);
  const board = await page.getByTestId('numberlink-board').boundingBox();
  if (!board) throw new Error('Numberlink board is missing');
  const targets = await page
    .locator('[data-cell][data-tone]')
    .evaluateAll((cells) =>
      cells.map((cell) => {
        const { width, left, right } = cell.getBoundingClientRect();
        return { width, left, right };
      })
    );
  expect(targets.length).toBeGreaterThan(1);
  for (const rect of targets) {
    expect(rect.width).toBeGreaterThanOrEqual(24);
    expect(rect.left).toBeGreaterThanOrEqual(board.x - 1);
    expect(rect.right).toBeLessThanOrEqual(board.x + board.width + 1);
  }
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]) {
  for (const state of ['new-drawing', 'five-by-five'])
    test(`storybook integration: Numberlink ${state} endpoint hit targets fit inside their canvas at ${viewport.width}/dark`, async ({
      page,
    }) => {
      await expectEndpointsInside(page, state, viewport);
    });
}

// regression: numberlink-endpoint-controls-clipped
test('storybook integration: literal tablet Numberlink endpoints fit their canvas', async ({
  page,
}) => {
  await expectEndpointsInside(page, 'five-by-five', {
    width: 768,
    height: 1024,
  });
});

test('storybook integration: Numberlink keyboard selection follows the endpoint itself', async ({
  page,
}) => {
  await open(page, 'screens-games-numberlink-editor--new-drawing', {
    width: 390,
    height: 844,
  });
  const first = page.getByTestId('numberlink-board-cell-0');
  const second = page.getByTestId('numberlink-board-cell-3');
  await first.focus();
  await first.press('ArrowDown');
  await expect(second).toBeFocused();
  await second.press('Enter');
  await expect(second).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('textbox', { name: 'Pair label' })).toHaveValue(
    '2'
  );
});

test('storybook integration: disabled and empty Numberlink placement states stay honest', async ({
  page,
}) => {
  await open(page, 'screens-games-numberlink-editor--disabled', {
    width: 390,
    height: 844,
  });
  await expect(page.getByTestId('numberlink-board-cell-0')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Board tool' })).toBeDisabled();
  await open(page, 'screens-games-numberlink-editor--no-pairs', {
    width: 390,
    height: 844,
  });
  await expect(page.getByRole('textbox', { name: 'Pair label' })).toHaveCount(
    0
  );
  await page.getByRole('button', { name: 'Board tool' }).click();
  await expect(page.getByRole('option', { name: 'New pair' })).toBeEnabled();
});

// regression: sokoban-palette-lift-crate-truncated
for (const viewport of [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
])
  test(`storybook integration: Sokoban full tool names fit equal-height tiles at ${viewport.width}/dark`, async ({
    page,
  }) => {
    await open(page, 'screens-games-sokoban-editor--new-board', viewport);
    const tools = page.getByTestId('sokoban-tools').getByRole('radio');
    await expect(
      page.getByRole('radio', { name: 'Lift crate', exact: true })
    ).toBeVisible();
    const measurements = await tools.evaluateAll(measureSokobanTools);
    expect(measurements.filter((item) => !item.visible || !item.fits)).toEqual(
      []
    );
    expect(
      measurements.find((item) => item.label === 'Lift crate')
    ).toBeDefined();
    for (const item of measurements) {
      const row = measurements.filter(
        (other) => Math.abs(other.top - item.top) <= 1
      );
      const tops = row.map((other) => other.firstLineTop ?? Number.NaN);
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
    }
    expect(
      Math.max(...measurements.map((item) => item.height)) -
        Math.min(...measurements.map((item) => item.height))
    ).toBeLessThanOrEqual(1);
  });

// regression: sokoban-palette-lift-crate-truncated
test('storybook integration: literal phone Lift crate label fits its tool', async ({
  page,
}) => {
  await open(page, 'screens-games-sokoban-editor--new-board', {
    width: 390,
    height: 844,
  });
  const tools = page.getByTestId('sokoban-tools').getByRole('radio');
  await expect(
    page.getByRole('radio', { name: 'Lift crate', exact: true })
  ).toBeVisible();
  const measurements = await tools.evaluateAll(measureSokobanTools);
  expect(measurements.filter((item) => !item.visible || !item.fits)).toEqual(
    []
  );
  expect(
    measurements.find((item) => item.label === 'Lift crate')
  ).toBeDefined();
  for (const item of measurements) {
    const row = measurements.filter(
      (other) => Math.abs(other.top - item.top) <= 1
    );
    const tops = row.map((other) => other.firstLineTop ?? Number.NaN);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
  }
  expect(
    Math.max(...measurements.map((item) => item.height)) -
      Math.min(...measurements.map((item) => item.height))
  ).toBeLessThanOrEqual(1);
});
