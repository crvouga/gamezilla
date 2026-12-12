import type { Page } from '@playwright/test';
import axe from 'axe-core';
import { expect, test } from '../../../storybook/browser-test';

function describeSeatFact(fact: Element, plate: DOMRect): string {
  const box = fact.getBoundingClientRect();
  return `${fact.textContent}: ${Math.round(box.left)}..${Math.round(box.right)} bottom ${Math.round(box.bottom)} in plate ${Math.round(plate.left)}..${Math.round(plate.right)} bottom ${Math.round(plate.bottom)}`;
}

function overflowingSeatFacts(nodes: Element[]): string[] {
  return nodes.flatMap((seat) => {
    const plate = seat.getBoundingClientRect();
    return [...seat.querySelectorAll(':scope > span > span')]
      .filter((fact) => {
        const box = fact.getBoundingClientRect();
        return (
          box.width > 0 &&
          (box.left < plate.left - 0.5 ||
            box.right > plate.right + 0.5 ||
            box.bottom > plate.bottom + 0.5)
        );
      })
      .map((fact) => describeSeatFact(fact, plate));
  });
}

async function open(page: Page, story: string) {
  await page.goto(`/iframe.html?id=${story}&viewMode=story`);
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run('#storybook-root');
    return result.violations.filter(
      (item) => item.impact === 'serious' || item.impact === 'critical'
    );
  });
  expect(violations).toEqual([]);
}

async function describeTable(page: Page): Promise<string> {
  return page.evaluate(() => {
    const table = document.querySelector<HTMLElement>(
      '[data-component="CardTable"] [role="group"]'
    );
    if (!table) return 'no table';
    const style = getComputedStyle(table);
    const rect = (el: Element) => {
      const box = el.getBoundingClientRect();
      return `${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}x${Math.round(box.height)}`;
    };
    const kids = [...table.children].map((child) => {
      const css = getComputedStyle(child);
      return `${child.localName}[${child.getAttribute('data-position') ?? child.getAttribute('data-component') ?? child.className.slice(0, 30)}] ${rect(child)} w=${css.width} cols=${css.gridColumnStart}/${css.gridColumnEnd} area=${css.gridArea} player=${child.getAttribute('data-player')}`;
    });
    const chain: string[] = [];
    let up: HTMLElement = table;
    for (let step = 0; step < 9; step += 1) {
      const next = up.parentElement;
      if (!next) break;
      up = next;
      const css = getComputedStyle(up);
      chain.push(
        `${up.localName}[${up.getAttribute('data-component') ?? up.getAttribute('data-testid') ?? ''}] ${rect(up)} display=${css.display} align=${css.alignItems} justify=${css.justifyContent} width=${css.width} ctype=${css.containerType}`
      );
    }
    return `chain ${chain.join(' ^ ')} || table ${rect(table)} columns=${style.gridTemplateColumns} rows=${style.gridTemplateRows} areas=${style.gridTemplateAreas} | ${kids.join(' | ')}`;
  });
}

for (const viewport of [
  { width: 320, height: 640 },
  { width: 430, height: 740 },
]) {
  for (const state of [
    'passing',
    'waiting-for-turn',
    'trick-taken',
    'game-over',
  ]) {
    // regression: hearts-compact-seat-facts-overflow
    test(`compact-phone Hearts ${state} at ${viewport.width}x${viewport.height}`, async ({
      page,
    }, info) => {
      await page.setViewportSize(viewport);
      await open(page, `screens-games-hearts-board--${state}`);
      if (state === 'passing' && viewport.width === 320) {
        const disclosure = page.getByTestId('game-session-board-table-toggle');
        await expect(disclosure).toBeVisible();
        await disclosure.press('Enter');
      }
      const seats = page.locator('[data-table-felt] section[data-position]');
      await expect(seats).toHaveCount(4);
      const overflow = await seats.evaluateAll(overflowingSeatFacts);
      expect(overflow, await describeTable(page)).toEqual([]);
      await info.attach('compact-phone', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    });
  }
}

for (const state of ['your-turn', 'draw-offered']) {
  test(`compact-phone ${state} board and commands at 360x640`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await open(page, `screens-game-sessions-stage--${state}`);
    const board = await page.locator('[data-game-board-content]').boundingBox();
    expect(board?.width).toBeGreaterThanOrEqual(200);
    if (state === 'draw-offered') {
      for (const id of ['game-session-agree', 'game-session-reject']) {
        const button = page.getByTestId(id);
        await expect(button).toBeInViewport();
        const box = await button.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        await button.focus();
        await expect(button).toBeFocused();
      }
    }
    await info.attach('compact-phone', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  });
}

test('compact-phone lobby last row remains reachable above its dock at 360x640', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, 'screens-game-sessions-setup--long-content');
  const lobby = page.locator('[data-component="GameLobbyScreen"]');
  const scroll = lobby.locator('[data-component="ScrollView"]').first();
  await scroll.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  const content = await lobby
    .locator('[data-component="ScrollViewContent"]')
    .first()
    .boundingBox();
  const dock = await lobby.locator('footer').boundingBox();
  expect(content).not.toBeNull();
  expect(dock).not.toBeNull();
  expect((content?.y ?? 0) + (content?.height ?? 0)).toBeLessThanOrEqual(
    (dock?.y ?? 0) + 1
  );
});

// regression: hearts-compact-seat-facts-overflow
test('compact-phone literal 320x640 Hearts seat facts stay inside their plate', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, 'screens-games-hearts-board--waiting-for-turn');
  const facts = page.locator(
    '[data-table-felt] section[data-position] > span > span'
  );
  expect(await facts.count()).toBeGreaterThan(0);
  const outside = await facts.evaluateAll((nodes) =>
    nodes
      .filter((node) => {
        const plate = node.closest('section')?.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return (
          plate &&
          box.width > 0 &&
          (box.left < plate.left - 0.5 ||
            box.right > plate.right + 0.5 ||
            box.bottom > plate.bottom + 0.5)
        );
      })
      .map((node) => node.textContent)
  );
  expect(outside).toEqual([]);
});

// regression: hearts-taker-seat-facts-crowd-the-hand
test('compact-phone literal 320x640 Hearts table stays within 256px when a side seat took the trick', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, 'screens-games-hearts-board--trick-taken');
  const table = await page.locator('[data-table-felt]').boundingBox();
  expect(table?.height).toBeLessThanOrEqual(256);
});
