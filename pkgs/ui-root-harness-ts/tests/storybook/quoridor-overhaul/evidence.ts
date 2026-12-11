// @io-wall-ok clock timers
import type { Page, TestInfo } from '@playwright/test';
import axe from 'axe-core';
import { expect } from '../../../storybook/browser-test';
import { auditQuoridorAccessibility } from './accessibility';

export async function observeQuoridorInput(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.assign(globalThis, { __STORYBOOK_HIGHLIGHT_INITIALIZED: true });
    const samples: {
      event: string;
      trusted: boolean;
      milliseconds: number;
      handledMilliseconds: number | null;
    }[] = [];
    const longTasks: number[] = [];
    Object.assign(window, { quoridorMetrics: { samples, longTasks } });
    for (const type of ['click', 'keydown', 'pointerdown']) {
      const handled = new WeakMap<Event, number>();
      window.addEventListener(type, (event) =>
        handled.set(event, performance.now())
      );
      document.addEventListener(
        type,
        (event) => {
          const start = performance.now();
          requestAnimationFrame(() => {
            const end = handled.get(event);
            samples.push({
              event: type,
              trusted: event.isTrusted,
              milliseconds: performance.now() - start,
              handledMilliseconds: end === undefined ? null : end - start,
            });
          });
        },
        true
      );
    }
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longTasks.push(entry.duration);
    }).observe({ type: 'longtask', buffered: true });
  });
}

export async function recordQuoridorState(
  page: Page,
  info: TestInfo,
  story: string
): Promise<void> {
  const playMilliseconds = await testStoryReady(page, story);
  const metrics: unknown = await page.evaluate(() => {
    const value: unknown = Reflect.get(window, 'quoridorMetrics');
    return value;
  });
  await page.addScriptTag({ content: axe.source });
  const accessibility = await page.evaluate(auditQuoridorAccessibility);
  await info.attach(`${story}-accessibility`, {
    body: JSON.stringify(accessibility, null, 2),
    contentType: 'application/json',
  });
  expect(
    accessibility.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical'
    )
  ).toEqual([]);
  await info.attach(`${story}-dark`, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  await info.attach(`${story}-metrics`, {
    body: JSON.stringify(
      {
        viewport: page.viewportSize(),
        playMilliseconds,
        metrics,
        limits:
          'Metrics are read before the accessibility audit, with the Storybook highlight addon disabled. milliseconds is capture-phase dispatch to the next animation frame; handledMilliseconds is capture to window bubble: after the board delegated handlers, before the preview forwards keys to the manager. playMilliseconds is navigation to scripted-play completion, dominated by test-library pacing. Event dispatch to next animation frame, not hardware input latency. Story play may use synthetic events. CPU throttling approximates a slower CPU; it is not a physical mobile device.',
      },
      null,
      2
    ),
    contentType: 'application/json',
  });
}

export async function warmQuoridorStory(
  page: Page,
  story: string
): Promise<void> {
  await testStoryReady(page, story);
}

export async function expectQuoridorStoryPasses(
  page: Page,
  story: string,
  motion: 'reduced' | 'system' = 'reduced'
): Promise<void> {
  await testStoryReady(page, story, motion);
}

const STORY_READY_MS = 30_000;

async function testStoryReady(
  page: Page,
  story: string,
  motion: 'reduced' | 'system' = 'reduced'
): Promise<number> {
  const started = Date.now();
  await page.goto(
    `/iframe.html?id=${story}&viewMode=story&globals=motion:${motion}`
  );
  await expect(page.locator('#storybook-root')).toHaveAttribute(
    'data-story-ready',
    'true',
    { timeout: STORY_READY_MS }
  );
  const playMilliseconds = Date.now() - started;
  await expect(page.locator('#storybook-root')).not.toHaveAttribute(
    'data-story-status',
    'error'
  );
  await page.evaluate(() => document.fonts.ready);
  return playMilliseconds;
}
