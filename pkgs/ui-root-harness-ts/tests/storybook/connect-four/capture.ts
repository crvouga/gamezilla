// @io-wall-ok clock timers
import type { Page, TestInfo } from '@playwright/test';
import type { Result } from 'axe-core';
import { expect } from '../../../storybook/browser-test';
import { isSeriousViolation, messageKeyOf, runStoryAxe } from '../story-axe';

export async function touchSpectatorColumn(page: Page) {
  const column = page.getByTestId('game-session-board-column-4');
  await expect(column).toHaveAttribute('aria-disabled', 'true');
  await column.scrollIntoViewIfNeeded();
  const box = await column.boundingBox();
  if (!box) throw new Error('Spectator column has no visible hit target');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

export async function openBoard(
  page: Page,
  story: string,
  motion: 'reduced' | 'system' = 'reduced'
) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  if (!isolatedPages.has(page)) {
    isolatedPages.add(page);
    await page.addInitScript(() => {
      Object.assign(globalThis, { __STORYBOOK_HIGHLIGHT_INITIALIZED: true });
    });
  }
  await page.goto(
    `/iframe.html?id=screens-games-connect-four-board--${story}&viewMode=story&globals=motion:${motion}`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await expect(page.locator('.sb-errordisplay')).not.toBeVisible();
  await page.evaluate(() => {
    window.onkeydown = null;
  });
  await page.evaluate(() => document.fonts.ready);
}

const isolatedPages = new WeakSet<Page>();

export async function measureDrop(
  page: Page,
  column: number,
  input: 'click' | 'touch' | 'keyboard' = 'click'
) {
  await armDropTiming(page, input === 'keyboard' ? 'click' : 'pointerup');
  const board = page.getByTestId('game-session-board');
  const before = await board.getAttribute('data-cells');
  const control = page.getByTestId(`game-session-board-column-${column}`);
  if (input === 'touch') await control.tap();
  else if (input === 'keyboard') await control.press('Space');
  else await control.click();
  await expect(board).not.toHaveAttribute('data-cells', before ?? '');
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-input-frame-ms',
    /.+/
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-updated-at-frame',
    'true'
  );
  expectSingleCellDropped(before, await board.getAttribute('data-cells'));
  return {
    input,
    milliseconds: Number(
      await page.locator('#storybook-root').getAttribute('data-input-frame-ms')
    ),
    nativeInputToFrameMilliseconds: Number(
      await page
        .locator('#storybook-root')
        .getAttribute('data-native-input-frame-ms')
    ),
  };
}

async function armDropTiming(page: Page, activation: 'click' | 'pointerup') {
  await page.evaluate((eventName) => {
    const root = document.querySelector('#storybook-root');
    if (!root) throw new Error('Missing canvas');
    const listeners = new AbortController();
    let inputStart = 0;
    const rememberInput = (event: Event) => {
      inputStart ||= event.timeStamp;
    };
    root.addEventListener('pointerdown', rememberInput, {
      capture: true,
      signal: listeners.signal,
    });
    root.addEventListener('keydown', rememberInput, {
      capture: true,
      signal: listeners.signal,
    });
    root.addEventListener(
      eventName,
      () => {
        const start = performance.now();
        const board = root.querySelector('[data-testid="game-session-board"]');
        const before = board?.getAttribute('data-cells');
        requestAnimationFrame(() => {
          listeners.abort();
          root.setAttribute(
            'data-native-input-frame-ms',
            String(performance.now() - inputStart)
          );
          root.setAttribute(
            'data-updated-at-frame',
            String(board?.getAttribute('data-cells') !== before)
          );
          root.setAttribute(
            'data-input-frame-ms',
            String(performance.now() - start)
          );
        });
      },
      { once: true, capture: true }
    );
    root.removeAttribute('data-input-frame-ms');
  }, activation);
}

function parseCells(raw: string | null): number[] {
  const parsed: unknown = JSON.parse(raw ?? '[]');
  if (!isNumberList(parsed))
    throw new Error(`Board cells are not a list of numbers: ${String(raw)}`);
  return parsed;
}

function isNumberList(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'number')
  );
}

function expectSingleCellDropped(before: string | null, after: string | null) {
  const oldCells = parseCells(before);
  const newCells = parseCells(after);
  expect(
    newCells.filter((value, index) => value !== oldCells[index])
  ).toHaveLength(1);
  expect(
    oldCells.every((value, index) => value === 0 || value === newCells[index])
  ).toBe(true);
}

export async function captureBoard(page: Page, info: TestInfo, name: string) {
  const audit = await auditBoard(page);
  const columns = await page.locator('[data-column]').evaluateAll((items) =>
    items.map((item) => {
      const rect = item.getBoundingClientRect();
      return {
        label: item.getAttribute('aria-label'),
        disabled: item.getAttribute('aria-disabled'),
        width: rect.width,
        height: rect.height,
        inViewport: rect.left >= 0 && rect.right <= innerWidth,
      };
    })
  );
  await info.attach(`${name}-audit`, {
    body: JSON.stringify({ ...audit, columns }, null, 2),
    contentType: 'application/json',
  });
  await info.attach(name, {
    body: await page.screenshot({
      path: info.outputPath(`${name}.png`),
      fullPage: true,
    }),
    contentType: 'image/png',
  });
  expect(audit.accessibility.filter(isSeriousViolation)).toEqual([]);
  expect(columns).toHaveLength(7);
  expect(columns.every((column) => column.inViewport)).toBe(true);
  expect(
    columns.every((column) => column.width >= 24 && column.height >= 24)
  ).toBe(true);
}

async function auditBoard(page: Page) {
  const report = await runStoryAxe(page);
  return {
    accessibility: report.violations,
    incomplete: summarizeBoardIncomplete(report.incomplete),
    contrastDiagnostics: await contrastDiagnosticsFor(page, report.incomplete),
  };
}

function summarizeBoardIncomplete(rules: readonly Result[]) {
  return rules.map((rule) => ({
    id: rule.id,
    impact: rule.impact,
    nodes: rule.nodes.length,
    messageKeys: [
      ...new Set(
        rule.nodes.flatMap((node) =>
          node.any.map((check) => messageKeyOf(check.data) ?? 'none')
        )
      ),
    ],
  }));
}

async function contrastDiagnosticsFor(page: Page, rules: readonly Result[]) {
  const nodes =
    rules.find((rule) => rule.id === 'color-contrast')?.nodes.slice(0, 12) ??
    [];
  const selectors = nodes.map((node) => String(node.target[0] ?? ''));
  const stacks = await page.evaluate(inspectBoardContrast, selectors);
  return nodes.map((node, index) => ({
    ...stacks[index],
    messageKeys: node.any.map((check) => messageKeyOf(check.data)),
  }));
}

function inspectBoardContrast(selectors: string[]) {
  return selectors.map((selector) => {
    const element = document.querySelector<HTMLElement>(selector);
    const rect = element?.getBoundingClientRect();
    const style = element ? getComputedStyle(element) : undefined;
    const stack = rect
      ? document
          .elementsFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2
          )
          .slice(0, 5)
          .map((item) => {
            const itemStyle = getComputedStyle(item);
            return {
              tag: item.tagName.toLowerCase(),
              className: (item.getAttribute('class') ?? '').slice(0, 80),
              backgroundColor: itemStyle.backgroundColor,
              backgroundImage: itemStyle.backgroundImage.slice(0, 80),
              opacity: itemStyle.opacity,
            };
          })
      : [];
    return {
      selector,
      color: style?.color,
      backgroundColor: style?.backgroundColor,
      stack,
    };
  });
}
