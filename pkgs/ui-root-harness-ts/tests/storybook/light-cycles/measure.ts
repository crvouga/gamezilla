// @io-wall-ok clock timers
import type { Page } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';

type Measurements = {
  inputToPaintMs: number[];
  frameMs: number[];
  longTasksMs: number[];
};

declare global {
  var lightCyclesMeasurements: Measurements;
  var stopLightCyclesMeasurements: () => void;
}

const MAX_FRAME_SAMPLES = 1_000_000;

export async function startMeasurements(page: Page): Promise<void> {
  await page.evaluate((maxSamples) => {
    const measurements: Measurements = {
      inputToPaintMs: [],
      frameMs: [],
      longTasksMs: [],
    };
    window.lightCyclesMeasurements = measurements;
    const sampler = { pending: 0, stopped: false };
    const sampleFrames = async () => {
      let previous: number | undefined;
      for (let index = 0; index < maxSamples && !sampler.stopped; index++) {
        const now = await new Promise<number>((resolve) => {
          sampler.pending = requestAnimationFrame(resolve);
        });
        if (previous !== undefined) measurements.frameMs.push(now - previous);
        previous = now;
      }
    };
    void sampleFrames();
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        measurements.longTasksMs.push(entry.duration);
    });
    observer.observe({ type: 'longtask', buffered: false });
    const arena = document.querySelector('[data-component="TrailArena"]');
    if (!arena) throw new Error('Arena missing from measurement');
    const input = () => {
      const start = performance.now();
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          measurements.inputToPaintMs.push(performance.now() - start)
        )
      );
    };
    arena.addEventListener('keydown', input, { capture: true });
    window.stopLightCyclesMeasurements = () => {
      sampler.stopped = true;
      cancelAnimationFrame(sampler.pending);
      observer.disconnect();
      arena.removeEventListener('keydown', input, { capture: true });
    };
  }, MAX_FRAME_SAMPLES);
}

async function measureSteeringTrial(page: Page) {
  await page.getByTestId('game-session-board-arena').focus();
  await startMeasurements(page);
  const rider = page.getByTestId('game-session-board-arena-rider-0');
  for (const heading of ['right', 'down', 'right'] as const) {
    for (let index = 0; index < 2; index++) {
      const coordinate = heading === 'right' ? 'data-x' : 'data-y';
      const previous = Number(await rider.getAttribute(coordinate));
      await page.keyboard.press(
        heading === 'right' ? 'ArrowRight' : 'ArrowDown'
      );
      await expect(rider).toHaveAttribute(coordinate, String(previous + 1));
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      );
    }
  }
  return finishMeasurements(page);
}

export const STEERING_TRIALS = 4;

export async function measureSteering(page: Page, cpuRate = 1) {
  const cdp = await page.context().newCDPSession(page);
  const all: Measurements = {
    inputToPaintMs: [],
    frameMs: [],
    longTasksMs: [],
  };
  for (let trial = 0; trial < STEERING_TRIALS; trial++) {
    if (trial > 0) {
      await page.reload();
      await expect(page.locator('#storybook-root')).toHaveAttribute(
        'data-story-ready',
        'true'
      );
      await page.evaluate(() => document.fonts.ready);
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
    const measured = await measureSteeringTrial(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    all.inputToPaintMs.push(...measured.inputToPaintMs);
    all.frameMs.push(...measured.frameMs);
    all.longTasksMs.push(...measured.longTasksMs);
  }
  return all;
}

export async function finishMeasurements(page: Page): Promise<Measurements> {
  return page.evaluate(() => {
    window.stopLightCyclesMeasurements();
    return window.lightCyclesMeasurements;
  });
}
