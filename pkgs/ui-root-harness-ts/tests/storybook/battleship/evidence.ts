import type { Page, TestInfo } from '@playwright/test';
import axe, { type AxeResults } from 'axe-core';
import { expect } from '../../../storybook/browser-test';
import { markStorybookHighlightReady, messageKeyOf } from '../axe-support';

export async function openBattleStory(page: Page, id: string, info?: TestInfo) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort()
  );
  await page.addInitScript(markStorybookHighlightReady);
  await page.goto(`/iframe.html?id=${id}&viewMode=story&globals=motion:system`);
  await page
    .locator(
      '#storybook-root[data-story-ready="true"], #storybook-root[data-story-status="error"]'
    )
    .waitFor({ state: 'attached' });
  if (info) {
    const layout = await captureBattleLayout(page, info);
    if (layout.storyError !== null)
      throw new Error(`${layout.storyError}\n${JSON.stringify(layout)}`);
  }
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true'
  );
  await expect(page.locator('#storybook-root')).not.toHaveAttribute(
    'data-story-status',
    'error'
  );
  await page.evaluate(() => document.fonts.ready);
  await settleMotion(page);
  await page.evaluate(() => {
    window.onkeydown = null;
  });
  expect(errors).toEqual([]);
  return errors;
}

export async function captureBattleEvidence(page: Page, info: TestInfo) {
  await info.attach('board', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  await page.addScriptTag({ content: axe.source });
  const results = await page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>('#storybook-root');
    if (!root) throw new Error('Missing Storybook root');
    return window.axe.run(root);
  });
  await info.attach('accessibility', {
    body: JSON.stringify(results),
    contentType: 'application/json',
  });
  await info.attach('accessibility-incomplete', {
    body: JSON.stringify(await incompleteSummary(page, results)),
    contentType: 'application/json',
  });
  expect(
    results.violations.filter(
      (item) => item.impact === 'serious' || item.impact === 'critical'
    )
  ).toEqual([]);
}

const CELL_ID = /-(target|aim|own|area|setup|place)-[a-j]?\d+$/i;

export async function captureBattleLayout(page: Page, info: TestInfo) {
  const layout = await page.evaluate((cellPattern) => {
    const cell = new RegExp(cellPattern, 'i');
    const boxes = [...document.querySelectorAll<HTMLElement>('[data-testid]')]
      .filter((element) => !cell.test(element.dataset['testid'] ?? ''))
      .slice(0, 80)
      .map((element) => {
        const box = element.getBoundingClientRect();
        return {
          testId: element.dataset['testid'],
          top: Math.round(box.top),
          bottom: Math.round(box.bottom),
          left: Math.round(box.left),
          right: Math.round(box.right),
        };
      });
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentHeight: document.documentElement.scrollHeight,
      storyError:
        document
          .querySelector('#storybook-root')
          ?.getAttribute('data-story-error') ?? null,
      boxes,
    };
  }, CELL_ID.source);
  await info.attach('layout', {
    body: JSON.stringify(layout),
    contentType: 'application/json',
  });
  return layout;
}

async function incompleteSummary(page: Page, results: AxeResults) {
  const reasons: Record<string, number> = {};
  const targets: string[] = [];
  for (const rule of results.incomplete)
    for (const node of rule.nodes) {
      const keys = [...node.any, ...node.all, ...node.none].map(
        (check) => `${rule.id}:${messageKeyOf(check.data) ?? check.id}`
      );
      for (const key of keys) reasons[key] = (reasons[key] ?? 0) + 1;
      if (rule.id === 'color-contrast' && targets.length < 12)
        targets.push(String(node.target[0]));
    }
  const contrast = await page.evaluate((selectors) => {
    return selectors.map((selector) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) return { selector, missing: true };
      const box = element.getBoundingClientRect();
      const stack = document
        .elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        .slice(0, 6)
        .map((hit) => {
          const style = getComputedStyle(hit);
          const dataset: DOMStringMap =
            hit instanceof HTMLElement || hit instanceof SVGElement
              ? hit.dataset
              : {};
          return {
            tag: hit.tagName.toLowerCase(),
            testId: dataset['testid'] ?? null,
            component: dataset['component'] ?? null,
            position: style.position,
            background: style.backgroundColor,
            backgroundImage: style.backgroundImage === 'none' ? null : 'set',
            opacity: style.opacity,
          };
        });
      const own = getComputedStyle(element);
      return {
        selector,
        color: own.color,
        background: own.backgroundColor,
        hitStack: stack,
      };
    });
  }, targets);
  return {
    incompleteRules: results.incomplete.map((rule) => ({
      id: rule.id,
      nodes: rule.nodes.length,
    })),
    reasons,
    contrast,
  };
}

export async function settleMotion(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => {
          const iterations = animation.effect?.getTiming().iterations;
          return iterations !== Number.POSITIVE_INFINITY;
        })
        .map((animation) => animation.finished.catch(() => undefined))
    ).then(() => undefined)
  );
}

const BATTLESHIP_LOCK_ON_MS = 900;

export async function outlastLockOn(page: Page) {
  await page
    .locator('#storybook-root')
    .evaluate(
      (root, ms) =>
        root.dispatchEvent(
          new CustomEvent('advance-story-time', { detail: ms })
        ),
      BATTLESHIP_LOCK_ON_MS
    );
}
