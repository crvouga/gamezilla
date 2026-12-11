// @io-wall-ok clock timers

import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';
import { attachHeartsText } from './attachments';
import { HEARTS_TIMING_CONDITIONS } from './evidence';

type Samples = {
  inputs: { event: string; milliseconds: number }[];
  longTasks: { start: number; milliseconds: number }[];
};

declare global {
  var heartsSamples: Samples | undefined;
}

export async function startHeartsMetrics(page: Page) {
  await page.evaluate(() => {
    const samples: Samples = { inputs: [], longTasks: [] };
    window.heartsSamples = samples;
    const observer = new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries())
        samples.longTasks.push({
          start: entry.startTime,
          milliseconds: entry.duration,
        });
    });
    observer.observe({ type: 'longtask', buffered: false });
    const afterTwoFrames = (callback: () => void): void => {
      requestAnimationFrame(() => requestAnimationFrame(callback));
    };
    for (const event of ['pointerdown', 'keydown']) {
      document.addEventListener(event, (input) => {
        if (!input.isTrusted) return;
        const start = input.timeStamp;
        afterTwoFrames(() => {
          samples.inputs.push({
            event,
            milliseconds: performance.now() - start,
          });
        });
      });
    }
  });
}

function waitThroughTwoFrames(): Promise<void> {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
}

export async function settleHeartsFrames(page: Page) {
  await page.evaluate(waitThroughTwoFrames);
}

export async function readHeartsMetrics(page: Page) {
  await settleHeartsFrames(page);
  return await page.evaluate(() => {
    const samples = window.heartsSamples;
    if (!samples) throw new Error('Missing Hearts input metrics');
    return samples;
  });
}

export async function saveHeartsMetrics(
  page: Page,
  info: TestInfo,
  rate: number
) {
  const samples = await readHeartsMetrics(page);
  expect(samples.inputs.length).toBeGreaterThan(0);
  const sorted = samples.inputs
    .map((sample) => sample.milliseconds)
    .sort((a, b) => a - b);
  await attachHeartsText(
    info,
    'input-render-metrics.json',
    JSON.stringify(
      {
        measurement:
          'Trusted input timestamp to second animation frame; a render-latency proxy, not INP',
        cpuThrottle: rate,
        conditions: HEARTS_TIMING_CONDITIONS,
        viewport: page.viewportSize(),
        browser: page.context().browser()?.version(),
        sampleCount: sorted.length,
        p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
        maximum: sorted.at(-1),
        ...samples,
        limits:
          'One deterministic fixture run on hosted Chromium. CPU throttling approximates constrained hardware; no physical phone or native build is established.',
      },
      null,
      2
    )
  );
}
